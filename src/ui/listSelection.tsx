import * as React from 'react';
import {
  DatagridClasses,
  DatagridHeader,
  DatagridHeaderCell,
  useDataProvider,
  useListContext,
  useNotify,
  useResourceContext,
  type DatagridHeaderProps,
  type Identifier,
  type RaRecord,
} from 'react-admin';
import { Box, Checkbox, Link, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { DIRECT_DB_RESOURCES } from '../dataProvider/openBalenaDataProvider';
import { ODATA_RESOURCES } from '../dataProvider/odataDataProvider';
import { t } from '../i18n';

// Selecting rows across pages. The header checkbox selects the page first (and shows a half state
// while more rows exist on other pages); a second click selects every row of the list (all pages,
// with the current filters); a third clears the selection. The toolbar row shows "5/10 selected"
// with a "Select all" / "Clear" link next to it.

type RowRule = ((record: RaRecord) => boolean) | undefined;

/** Per list: which rows may be selected (the Datagrid's isRowSelectable) and the last "select all". */
type SelectionState = { isRowSelectable: RowRule; allIds: Identifier[] | null };

const SelectionStateContext = React.createContext<React.MutableRefObject<SelectionState> | null>(null);

export const SelectionStateProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const state = React.useRef<SelectionState>({ isRowSelectable: undefined, allIds: null });
  return <SelectionStateContext.Provider value={state}>{children}</SelectionStateContext.Provider>;
};

/** Called by the Datagrid so that "select all" leaves out the rows it would not let you select. */
export const useRegisterRowRule = (isRowSelectable: RowRule) => {
  const state = React.useContext(SelectionStateContext);
  if (state) state.current.isRowSelectable = isRowSelectable;
};

const sameIds = (a: Identifier[], b: Identifier[]) => {
  if (a.length !== b.length) return false;
  const set = new Set(a.map(String));
  return b.every((id) => set.has(String(id)));
};

export const useListSelection = (rowRule?: RowRule) => {
  const state = React.useContext(SelectionStateContext);
  const resource = useResourceContext();
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const { data, total, filter, filterValues, getData, selectedIds = [], onSelect, onUnselectItems } = useListContext();
  const [loading, setLoading] = React.useState(false);
  const isRowSelectable = rowRule ?? state?.current.isRowSelectable;

  const pageIds = (data ?? []).filter((record) => !isRowSelectable || isRowSelectable(record)).map((r) => r.id);
  const selected = new Set(selectedIds.map(String));
  const pageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(String(id)));
  const allIds = state?.current.allIds;
  const allSelected =
    selectedIds.length > 0 &&
    ((total != null && selectedIds.length >= total) || (!!allIds && sameIds(allIds, selectedIds)));

  const selectPage = () => onSelect([...selectedIds, ...pageIds.filter((id) => !selected.has(String(id)))]);

  const selectAll = async () => {
    if (!resource || total == null || !getData) return;
    setLoading(true);
    try {
      // the API's resources can return just the ids
      const projected = !isRowSelectable && !DIRECT_DB_RESOURCES.has(resource) && resource in ODATA_RESOURCES;
      const rows = projected
        ? (
            await dataProvider.getList(resource, {
              pagination: { page: 1, perPage: Math.max(total, 1) },
              sort: { field: 'id', order: 'ASC' },
              filter: { ...filter, ...filterValues, 'select@': 'id' },
            })
          ).data
        : await getData();
      const ids = rows.filter((record) => !isRowSelectable || isRowSelectable(record)).map((r) => r.id);
      if (state) state.current.allIds = ids;
      onSelect(ids);
    } catch (error) {
      notify(t('Could not select all rows: %{error}', { error: (error as Error).message }), { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const clear = () => {
    if (state) state.current.allIds = null;
    onUnselectItems();
  };

  /** The header checkbox: page, then everything, then nothing. */
  const toggle = () => {
    if (allSelected) clear();
    else if (pageSelected) void selectAll();
    else selectPage();
  };

  return { count: selectedIds.length, total, allSelected, pageSelected, loading, selectAll, clear, toggle };
};

/** react-admin's Datagrid header with the page / all / none checkbox. */
export const SelectionDatagridHeader: React.FC<DatagridHeaderProps> = (props) => {
  const { children, className, hasExpand = false, hasBulkActions = false, isRowSelectable } = props;
  const { sort, setSort, selectedIds } = useListContext();
  const selection = useListSelection(isRowSelectable);
  const updateSort = React.useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      event.stopPropagation();
      if (!setSort) return;
      const field = event.currentTarget.dataset.field!;
      const order =
        sort?.field === field ? (sort.order === 'ASC' ? 'DESC' : 'ASC') : (event.currentTarget.dataset.order as string);
      setSort({ field, order: order as 'ASC' | 'DESC' });
    },
    [sort?.field, sort?.order, setSort],
  );
  // expandable rows keep react-admin's header (expand-all button); none of our lists has them
  if (hasExpand) return <DatagridHeader {...props} />;
  const label = selection.allSelected
    ? t('Clear selection')
    : selection.pageSelected
      ? t('Select all %{count} rows', { count: selection.total ?? '' })
      : t('Select this page');
  return (
    <TableHead className={[className, DatagridClasses.thead].filter(Boolean).join(' ')}>
      <TableRow className={`${DatagridClasses.row} ${DatagridClasses.headerRow}`}>
        {hasBulkActions && selectedIds ? (
          <TableCell padding='checkbox' className={DatagridClasses.headerCell}>
            <Checkbox
              className='select-all'
              color='primary'
              title={label}
              slotProps={{ input: { 'aria-label': label } }}
              checked={selection.allSelected}
              indeterminate={!selection.allSelected && selection.count > 0}
              disabled={selection.loading}
              onChange={selection.toggle}
              onClick={(event) => event.stopPropagation()}
            />
          </TableCell>
        ) : null}
        {React.Children.map(children, (field, index) =>
          React.isValidElement<{ source?: string; sortBy?: string }>(field) ? (
            <DatagridHeaderCell
              className={`${DatagridClasses.headerCell} column-${field.props.source}`}
              sort={sort}
              field={field}
              isSorting={sort?.field === (field.props.sortBy || field.props.source)}
              key={field.props.source || index}
              updateSort={updateSort}
            />
          ) : null,
        )}
      </TableRow>
    </TableHead>
  );
};

/** "5/10 selected · Select all" in the list's toolbar row, while rows are selected. */
export const SelectionSummary: React.FC = () => {
  const selection = useListSelection();
  if (!selection.count) return null;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, whiteSpace: 'nowrap' }}>
      <Typography variant='body2' color='text.secondary'>
        {selection.count}
        {selection.total != null ? `/${selection.total}` : ''} {t('selected')}
      </Typography>
      <Link
        component='button'
        variant='body2'
        underline='hover'
        disabled={selection.loading}
        onClick={selection.allSelected ? selection.clear : () => void selection.selectAll()}
      >
        {selection.allSelected ? t('Clear') : t('Select all')}
      </Link>
    </Box>
  );
};
