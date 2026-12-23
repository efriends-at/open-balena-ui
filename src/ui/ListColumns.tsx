import * as React from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { HeartbeatStatusIcon, VpnStatusIcon } from './DeviceConnectivityStatusIcon';
import {
  BooleanField,
  DateField,
  FunctionField,
  ReferenceArrayField,
  ReferenceField,
  ReferenceManyCount,
  ReferenceManyField,
  ReferenceOneField,
  NumberField,
  TextField as RaTextField,
  useListContext,
  useStore,
} from 'react-admin';
import { Datagrid } from './emptyAwareList';
import { Box, Button, Checkbox, Divider, Popover, Typography } from '@mui/material';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import SettingsIcon from '@mui/icons-material/Settings';
import { ColumnsButtonSlot } from './FilterChipsSlot';
import { DIRECT_DB_RESOURCES } from '../dataProvider/openBalenaDataProvider';
import {
  inferFields,
  mergeFields,
  REFERENCE_LABELS,
  REFERENCE_TARGETS,
  type FieldType,
  type FilterField,
} from '../lib/genericFilter';
import {
  arrangeColumns,
  columnLabel,
  extraColumns,
  isColumnVisible,
  moveColumn,
  toggleColumn,
  uniqueKeys,
  type ColumnPrefs,
  type ColumnSpec,
} from '../lib/listColumns';
import { t } from '../i18n';

// Column chooser for every list (AppList wraps the list's Datagrid in ConfigurableDatagrid): an icon
// at the right end of the table header opens a menu to show, hide and reorder the columns, the
// declared ones and one per record field the list does not show. The choice is stored per list in
// react-admin's store (localStorage), like the list's sort and filters.

const NOT_FILTERABLE = new Set<unknown>([
  ReferenceManyCount,
  ReferenceManyField,
  ReferenceArrayField,
  ReferenceOneField,
]);

const childType = (element: React.ReactElement | undefined): FieldType => {
  if (!element) return 'text';
  if (element.type === BooleanField) return 'boolean';
  if (element.type === DateField) return 'date';
  if (element.type === NumberField) return 'number';
  const declared = (element.props as { filterType?: FieldType }).filterType;
  return declared ?? 'text';
};

type ColumnProps = {
  label?: unknown;
  source?: string;
  sortBy?: string;
  /** field to filter by, for columns that show a field without a `source` prop (e.g. SemVerTextField) */
  filterSource?: string;
  /** filter type, for custom fields the describer cannot recognise */
  filterType?: FieldType;
  /** path the filter compares (OData resources), e.g. 'release tag/value' */
  filterPath?: string;
  /** filterPath goes through a to-many navigation: "any related record matches" */
  filterMany?: boolean;
  reference?: string;
  children?: React.ReactNode;
};

/** Column specs of the Datagrid's children (the order and keys match `columnElements`). */
export const describeColumns = (children: React.ReactNode, resource: string | undefined): ColumnSpec[] => {
  const references = !!resource && !DIRECT_DB_RESOURCES.has(resource);
  const elements = columnElements(children);
  const specs = elements.map((element): Omit<ColumnSpec, 'key'> => {
    const props = element.props as ColumnProps;
    const label = columnLabel(props.label, props.source);
    if (!label) return { label: '', covers: [], filterable: false, fixed: true };
    // explicit filter path (e.g. the tags of a release: 'release tag/value', through a to-many navigation)
    if (references && props.filterPath) {
      return {
        label,
        path: props.filterPath,
        type: props.filterType,
        many: !!props.filterMany,
        covers: [],
        filterable: true,
      };
    }
    if (NOT_FILTERABLE.has(element.type)) return { label, covers: [], filterable: false };
    if (element.type === ReferenceField && props.source) {
      const child = React.Children.toArray(props.children).find(React.isValidElement) as
        React.ReactElement<ColumnProps> | undefined;
      const childSource = child?.props.source;
      // the list's own record shown through a ReferenceField (e.g. a link to the device): its field
      if (props.source === 'id' && props.reference === resource && childSource) {
        return { label, source: childSource, covers: [childSource], filterable: true };
      }
      return {
        label,
        path: references && childSource ? `${props.source}/${childSource}` : undefined,
        type: props.filterType ?? childType(child),
        covers: [props.source],
        filterable: references && !!childSource,
      };
    }
    const source = props.filterSource ?? props.source;
    return {
      label,
      source,
      type: props.filterType,
      covers: [props.source, props.filterSource, props.sortBy].filter((s): s is string => !!s),
      filterable: !!source,
    };
  });
  const keys = uniqueKeys(specs.map((spec, index) => spec.label || spec.source || `#${index}`));
  return specs.map((spec, index) => ({ ...spec, key: keys[index] }));
};

/**
 * Sort path of a reference column (OData resources): the shown field of the referenced record,
 * through nested references (e.g. 'service/application/app name'), so that a "Fleet" column sorts
 * by the fleet's name rather than its id. Undefined: keep the column's own sorting.
 */
export const referenceSortPath = (
  element: React.ReactElement,
  resource: string | undefined,
  depth = 0,
): string | undefined => {
  const props = element.props as ColumnProps & { sortable?: boolean };
  if (element.type !== ReferenceField || !props.source || depth > 4) return undefined;
  const child = React.Children.toArray(props.children).find(React.isValidElement) as
    React.ReactElement<ColumnProps> | undefined;
  if (!child) return undefined;
  const inner =
    child.type === ReferenceField
      ? referenceSortPath(child, undefined, depth + 1)
      : (child.props.sortBy ?? child.props.source);
  if (!inner) return undefined;
  // the list's own record shown through a ReferenceField (e.g. a link to the device)
  if (depth === 0 && props.source === 'id' && props.reference === resource) return inner;
  return `${props.source}/${inner}`;
};

/** The column element with the sort path of its reference (if any and not set explicitly). */
const withSortPath = (element: React.ReactElement, resource: string | undefined, references: boolean) => {
  const props = element.props as ColumnProps & { sortable?: boolean };
  if (!references || props.sortBy || props.sortable === false) return element;
  const sortBy = referenceSortPath(element, resource);
  return sortBy ? React.cloneElement(element, { sortBy } as any) : element;
};

export const columnElements = (children: React.ReactNode): React.ReactElement[] =>
  React.Children.toArray(children).flatMap((child) =>
    !React.isValidElement(child)
      ? []
      : child.type === React.Fragment
        ? columnElements((child.props as { children?: React.ReactNode }).children)
        : [child],
  );

/** Fields seen so far in this list (kept when a filter leaves no rows to infer them from). */
export const useSeenFields = (resource: string | undefined, records: unknown[] | undefined): FilterField[] => {
  const [fields, setFields] = React.useState<FilterField[]>([]);
  const references = !!resource && !DIRECT_DB_RESOURCES.has(resource);
  React.useEffect(() => setFields([]), [resource]);
  React.useEffect(() => {
    if (records?.length) setFields((known) => mergeFields(known, inferFields(records as any[], references)));
  }, [records, references]);
  return fields;
};

/** Name the list's column choice is stored under, if not its resource (AppList `settingsKey`). */
export const ListSettingsKeyContext = React.createContext<string | undefined>(undefined);

export const columnsStoreKey = (settingsKey: string | undefined) => `columns.${settingsKey ?? 'unknown'}`;

/** All columns of a list (declared + extras) in the user's order, with the stored preferences. */
export const useListColumns = (declared: ColumnSpec[] | undefined, resource: string | undefined) => {
  const { data } = useListContext();
  const settingsKey = React.useContext(ListSettingsKeyContext);
  const fields = useSeenFields(resource, data);
  const [prefs, setPrefs] = useStore<ColumnPrefs>(columnsStoreKey(settingsKey ?? resource), {});
  const columns = React.useMemo(
    () => (declared ? arrangeColumns([...declared, ...extraColumns(fields, declared)], prefs.order) : []),
    [declared, fields, prefs.order],
  );
  return { columns, fields, prefs, setPrefs };
};

const truncate = { maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const;

/** Cell for an extra column (a record field the list does not declare). */
const extraElement = (column: ColumnSpec, references: boolean): React.ReactElement => {
  const source = column.source!;
  const target = REFERENCE_TARGETS[source];
  if (column.type === 'reference' && references && target) {
    const labelField = REFERENCE_LABELS[source]?.split('/');
    const shown = labelField?.length === 2 ? labelField[1] : 'id';
    return (
      <ReferenceField key={column.key} label={column.label} source={source} reference={target} link={false}>
        <RaTextField source={shown} />
      </ReferenceField>
    );
  }
  // device connectivity as balenaCloud shows it: a green check when online / connected
  if (source === 'api heartbeat state' || source === 'is connected to vpn') {
    const Icon = source === 'api heartbeat state' ? HeartbeatStatusIcon : VpnStatusIcon;
    return (
      <FunctionField
        key={column.key}
        label={column.label}
        source={source}
        render={(record: Record<string, unknown>) => <Icon record={record} size='small' />}
      />
    );
  }
  // other yes/no fields: a green check for yes, a dash for no
  if (column.type === 'boolean') {
    return (
      <FunctionField
        key={column.key}
        label={column.label}
        source={source}
        render={(record: Record<string, unknown>) =>
          record?.[source] === true ? (
            <CheckCircleIcon fontSize='small' color='success' aria-label={t('yes')} sx={{ verticalAlign: 'middle' }} />
          ) : record?.[source] === false ? (
            <Typography component='span' variant='body2' color='text.disabled'>
              –
            </Typography>
          ) : null
        }
      />
    );
  }
  if (column.type === 'date') return <DateField key={column.key} label={column.label} source={source} showTime />;
  return (
    <FunctionField
      key={column.key}
      label={column.label}
      source={source}
      render={(record: Record<string, unknown>) => {
        const value = record?.[source];
        if (value === null || value === undefined) return null;
        const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        return (
          <Typography component='span' variant='body2' title={text} sx={{ ...truncate, display: 'block' }}>
            {text}
          </Typography>
        );
      }}
    />
  );
};

const ColumnsMenu: React.FC<{
  columns: ColumnSpec[];
  prefs: ColumnPrefs;
  setPrefs: (prefs: ColumnPrefs) => void;
}> = ({ columns, prefs, setPrefs }) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [dragging, setDragging] = React.useState<number | null>(null);
  const [over, setOver] = React.useState<number | null>(null);
  const configurable = columns.filter((column) => !column.fixed);
  const keys = configurable.map((column) => column.key);
  const changed = !!(prefs.order?.length || prefs.hidden?.length || prefs.shown?.length);

  const drop = (to: number) => {
    if (dragging !== null) setPrefs({ ...prefs, order: moveColumn(keys, dragging, to) });
    setDragging(null);
    setOver(null);
  };

  return (
    <>
      <Button
        size='small'
        variant='text'
        startIcon={<SettingsIcon />}
        aria-label={t('Columns')}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {t('Manage columns')}
      </Button>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ py: 1, minWidth: 260, maxHeight: '70vh', overflowY: 'auto' }}>
          <Typography variant='subtitle2' sx={{ px: 2, pb: 0.5 }}>
            {t('Columns')}
          </Typography>
          <Typography variant='caption' color='text.secondary' sx={{ px: 2, display: 'block', pb: 1 }}>
            {t('Show, hide and drag to reorder')}
          </Typography>
          {configurable.map((column, index) => (
            <Box
              key={column.key}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                setDragging(index);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(index);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                drop(index);
              }}
              sx={{
                'display': 'flex',
                'alignItems': 'center',
                'pl': 1,
                'pr': 2,
                'cursor': 'grab',
                'opacity': dragging === index ? 0.4 : 1,
                'borderTop': '2px solid',
                'borderColor': over === index && dragging !== null && dragging > index ? 'primary.main' : 'transparent',
                'borderBottom': '2px solid',
                'borderBottomColor':
                  over === index && dragging !== null && dragging < index ? 'primary.main' : 'transparent',
                '&:hover': { backgroundColor: 'action.hover' },
              }}
            >
              <DragIndicatorIcon fontSize='small' sx={{ color: 'text.disabled', mr: 0.5 }} />
              <Checkbox
                size='small'
                checked={isColumnVisible(column, prefs)}
                onChange={() => setPrefs(toggleColumn(prefs, column))}
                inputProps={{ 'aria-label': t('show column %{label}', { label: t(column.label) }) }}
                sx={{ p: 0.5 }}
              />
              <Typography variant='body2' sx={{ ml: 0.5, flex: 1 }}>
                {t(column.label)}
              </Typography>
            </Box>
          ))}
          <Divider sx={{ my: 1 }} />
          <Box sx={{ px: 2 }}>
            <Button variant='outlined' disabled={!changed} onClick={() => setPrefs({})}>
              {t('Reset to default')}
            </Button>
          </Box>
        </Box>
      </Popover>
    </>
  );
};

/**
 * The list's Datagrid with the user's column choice: declared columns and extra field columns in
 * the stored order, hidden ones left out, action columns (no label) last.
 */
export const ConfigurableDatagrid: React.FC<{
  datagrid: React.ReactElement<React.ComponentProps<typeof Datagrid>>;
  declared: ColumnSpec[];
  resource: string | undefined;
}> = ({ datagrid, declared, resource }) => {
  const { columns, prefs, setPrefs } = useListColumns(declared, resource);
  const references = !!resource && !DIRECT_DB_RESOURCES.has(resource);
  const elements = columnElements(datagrid.props.children);
  const byKey = new Map(declared.map((column, index) => [column.key, elements[index]]));
  const visible = columns.filter((column) => !column.fixed && isColumnVisible(column, prefs));
  const fixed = columns.filter((column) => column.fixed);
  const children = [...visible, ...fixed].map((column) =>
    withSortPath(
      column.extra ? extraElement(column, references) : React.cloneElement(byKey.get(column.key)!, { key: column.key }),
      resource,
      references,
    ),
  );
  return (
    <Box
      sx={{
        // the table's width must not widen the page (react-admin's layout grows to fit its
        // content): the box takes its width from the page and a wide table scrolls inside it
        contain: 'inline-size',
      }}
    >
      <ColumnsButtonSlot>
        <ColumnsMenu columns={columns} prefs={prefs} setPrefs={setPrefs} />
      </ColumnsButtonSlot>
      <Box sx={{ overflowX: 'auto' }}>{React.cloneElement(datagrid, {}, children)}</Box>
    </Box>
  );
};

/**
 * Replaces the first Datagrid in a list's children (also below wrappers such as DeviceListRefresh)
 * by a ConfigurableDatagrid. Returns the new children and the Datagrid's declared columns.
 */
export const withConfigurableDatagrid = (
  children: React.ReactNode,
  resource: string | undefined,
): { children: React.ReactNode; declared?: ColumnSpec[] } => {
  let declared: ColumnSpec[] | undefined;
  const visit = (node: React.ReactNode, depth: number): React.ReactNode =>
    React.Children.map(node, (child) => {
      if (declared || !React.isValidElement(child) || depth > 3) return child;
      if (child.type === Datagrid) {
        declared = describeColumns((child.props as { children?: React.ReactNode }).children, resource);
        return <ConfigurableDatagrid datagrid={child as any} declared={declared} resource={resource} />;
      }
      const inner = (child.props as { children?: React.ReactNode }).children;
      if (inner === undefined || typeof inner === 'function') return child;
      const replaced = visit(inner, depth + 1);
      return declared ? React.cloneElement(child, {}, replaced) : child;
    });
  const next = visit(children, 0);
  return { children: declared ? next : children, declared };
};
