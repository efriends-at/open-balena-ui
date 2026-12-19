import * as React from 'react';
import {
  BulkDeleteButton,
  CreateButton,
  ExportButton,
  FilterButton,
  List as RaList,
  TopToolbar,
  useListContext,
  useResourceContext,
  useResourceDefinition,
  type ListProps,
} from 'react-admin';
import { Box, Button, Divider, Popover } from '@mui/material';
import { SelectionStateProvider, SelectionSummary } from './listSelection';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import GenericFilter from './GenericFilter';
import { GENERIC_FILTER } from '../lib/genericFilter';
import type { ColumnSpec } from '../lib/listColumns';
import { withConfigurableDatagrid } from './ListColumns';
import { ColumnsButtonSlotProvider, FilterChipsSlotProvider } from './FilterChipsSlot';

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

// The menu content stays mounted while closed (keepMounted): buttons like "Create" own the dialog
// they open, which must survive the menu closing. A Popover with plain buttons rather than a MUI
// Menu, because MenuList's type-ahead would catch keystrokes typed into those dialogs.
const ActionsMenu: React.FC<{ base: React.ReactNode; bulk: React.ReactNode }> = ({ base, bulk }) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const { selectedIds = [], onUnselectItems } = useListContext();
  const count = bulk ? selectedIds.length : 0;
  return (
    <>
      <Button size='small' endIcon={<ArrowDropDownIcon />} onClick={(event) => setAnchor(event.currentTarget)}>
        Actions
      </Button>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={close}
        keepMounted
        disableRestoreFocus
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box
          // A click on any action closes the menu. Capture phase: buttons like "Create" stop the
          // click's propagation (so that it does not reach datagrid rows), a bubbling handler here
          // would never see it. Clicks inside their dialogs pass here too; the menu is closed then.
          onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest('button, a, [role="menuitem"]')) close();
          }}
          sx={{
            'display': 'flex',
            'flexDirection': 'column',
            'alignItems': 'stretch',
            'py': 0.5,
            'minWidth': 200,
            // the lists' own actions come wrapped in a TopToolbar: flatten it into this column
            '& .MuiToolbar-root': { display: 'contents' },
            // every entry looks the same, whatever variant (contained, outlined, error, ...) the
            // button has when it stands in a toolbar
            '& .MuiButton-root': {
              'justifyContent': 'flex-start',
              'borderRadius': 0,
              'border': 'none',
              'boxShadow': 'none',
              'background': 'none',
              'color': 'text.primary',
              'height': 32,
              'px': 2,
              'py': 0.75,
              'whiteSpace': 'nowrap',
              '&:hover': { background: 'none', backgroundColor: 'action.hover', boxShadow: 'none' },
              '&.Mui-disabled': { color: 'text.disabled', background: 'none' },
              '& .MuiButton-startIcon, & .MuiButton-icon': { color: 'inherit' },
            },
          }}
        >
          {base}
          {base && bulk ? <Divider sx={{ my: 0.5 }} /> : null}
          {bulk ? <SelectionActions>{bulk}</SelectionActions> : null}
          {bulk ? (
            <Button size='small' disabled={count === 0} onClick={() => onUnselectItems()}>
              Clear selection{count ? ` (${count})` : ''}
            </Button>
          ) : null}
        </Box>
      </Popover>
    </>
  );
};

// FilterButton's own label is "Add filter"; our filters are all alwaysOn, so it only saves queries.
const saveFiltersSx = {
  '& .add-filter': {
    'fontSize': 0,
    '& .MuiButton-startIcon': {
      '& svg': { display: 'none' },
      '&::before': {
        content: '""',
        display: 'block',
        width: '18px',
        height: '18px',
        mask: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z'/%3E%3C/svg%3E")`,
        maskSize: 'contain',
        backgroundColor: 'currentColor',
      },
    },
    '&::after': { content: '"Save Filters"', fontSize: '0.8125rem' },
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
}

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
  filters,
  children,
  ...props
}) => {
  const resource = useResourceContext(props);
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
      <FilterButton />
      {hasMenu ? <ActionsMenu base={base || null} bulk={bulk || null} /> : null}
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
    <SelectionStateProvider>
      <FilterChipsSlotProvider value={chipSlot}>
        <ColumnsButtonSlotProvider value={columnsSlot}>
          <Box sx={{ display: 'contents' }} onMouseOver={showCutText}>
            <RaList
              // no "No X yet" page: an empty list keeps its toolbar and shows an empty table
              empty={false}
              {...props}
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
  );
};

export default List;
