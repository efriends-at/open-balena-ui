import { Box, CircularProgress, Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import * as React from 'react';
import { Datagrid as RaDatagrid, FieldTitle, List as RaList, useListContext, useResourceContext } from 'react-admin';
import type { DatagridProps, ListProps } from 'react-admin';
import { SelectionDatagridHeader, useRegisterRowRule } from './listSelection';
import { t } from '../i18n';

/**
 * Lists and tables that stay as they are when there is nothing to show: the page keeps its toolbar
 * and filters (no "No X yet. Do you want to add one?" page), and the table keeps its column headers
 * with one centered line saying there is no data. Use these instead of react-admin's List/Datagrid,
 * and TableStatusRow in tables built by hand, so that every table says "loading" and "no data" alike.
 */

const Spinner: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <CircularProgress size={size} aria-label={t('Loading')} sx={{ display: 'block', mx: 'auto' }} />
);

/** The one row of a table without rows: a centered spinner while loading, else "No data". */
export const TableStatusRow: React.FC<{ colSpan: number; loading?: boolean; message?: React.ReactNode }> = ({
  colSpan,
  loading,
  message = t('No data'),
}) => (
  <TableRow>
    <TableCell colSpan={Math.max(colSpan, 1)} align='center' sx={{ color: 'text.secondary', py: 3 }}>
      {loading ? <Spinner /> : message}
    </TableCell>
  </TableRow>
);

/** The column titles of a table built by hand, like a datagrid's. */
export const TableHeaders: React.FC<{ headers: React.ReactNode[] }> = ({ headers }) => (
  <TableHead>
    <TableRow>
      {headers.map((header, index) => (
        <TableCell key={index} className='RaDatagrid-headerCell'>
          {header}
        </TableCell>
      ))}
    </TableRow>
  </TableHead>
);

export const EmptyTable: React.FC<{
  headers: React.ReactNode[];
  message?: React.ReactNode;
  loading?: boolean;
  size?: 'small' | 'medium';
}> = ({ headers, message, loading, size = 'small' }) => (
  <Table size={size} className='RaDatagrid-table'>
    <TableHeaders headers={headers} />
    <TableBody>
      <TableStatusRow colSpan={headers.length} loading={loading} message={message} />
    </TableBody>
  </Table>
);

const EmptyDatagrid: React.FC<{
  fields: React.ReactNode;
  size?: 'small' | 'medium';
  loading?: boolean;
  message?: React.ReactNode;
}> = ({ fields, size, loading, message }) => {
  const resource = useResourceContext();
  const headers = React.Children.toArray(fields)
    .filter(React.isValidElement)
    .map((field) => {
      const { label, source } = field.props as { label?: React.ReactNode; source?: string };
      if (label === false || label === '') return '';
      return typeof label === 'string' || label == null ? (
        <FieldTitle label={label as string | undefined} source={source} resource={resource} />
      ) : (
        label
      );
    });
  return <EmptyTable headers={headers} size={size} loading={loading} message={message} />;
};

/** A warning in place of "No data" (e.g. the rows could not be read), as tall as that row. */
export const TableStatusWarning: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box
    component='span'
    sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, color: 'warning.main', textAlign: 'left' }}
  >
    <WarningAmberIcon fontSize='small' />
    {children}
  </Box>
);

export const Datagrid: React.FC<DatagridProps & { emptyMessage?: React.ReactNode }> = ({
  children,
  empty,
  emptyMessage,
  size = 'small',
  ...props
}) => {
  const { isPending } = useListContext();
  useRegisterRowRule(props.isRowSelectable);
  // While the first page loads the table is already there, with its headers and a centered spinner
  // (react-admin would show only the table's top border until the data arrives).
  if (isPending && !props.data) return <EmptyDatagrid fields={children} size={size} loading />;
  return (
    <RaDatagrid
      size={size}
      empty={empty ?? <EmptyDatagrid fields={children} size={size} message={emptyMessage} />}
      // the select-all checkbox selects the page, then all pages (listSelection)
      header={SelectionDatagridHeader}
      {...props}
    >
      {children}
    </RaDatagrid>
  );
};

export const List: React.FC<ListProps> = (props) => <RaList empty={false} {...props} />;

/** A centered spinner for a page that waits for something before it can draw its list. */
export const PageLoading: React.FC = () => (
  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
    <Spinner size={28} />
  </Box>
);

/** The same centered "No data" for content that is not a table (e.g. a grid of cards). */
export const PageEmpty: React.FC = () => (
  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8, color: 'text.secondary' }}>{t('No data')}</Box>
);
