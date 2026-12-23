import * as React from 'react';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import {
  Box,
  CircularProgress,
  IconButton,
  MenuItem,
  MenuList,
  Popover,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import type { RaRecord, SortPayload } from 'react-admin';
import { Link } from 'react-router-dom';
import { usePartialList } from './usePartialList';
import { t } from '../i18n';

const SHOWN = 50;
const SEARCH_DELAY_MS = 250;

export interface RecordSwitcherProps {
  /** what is switched, e.g. "fleet" */
  name: string;
  resource: string;
  /** the fields the entries need, besides the id */
  fields: string[];
  /** the field that is searched */
  searchField: string;
  filter?: Record<string, unknown>;
  sort: SortPayload;
  currentId: number | string;
  to: (record: RaRecord) => string;
  children: (record: RaRecord) => React.ReactNode;
  onNavigate: (event: React.MouseEvent, to: string) => void;
}

const SwitcherList: React.FC<RecordSwitcherProps & { onClose: () => void }> = ({
  name,
  resource,
  fields,
  searchField,
  filter,
  sort,
  currentId,
  to,
  children,
  onNavigate,
  onClose,
}) => {
  const list = React.useRef<HTMLUListElement>(null);
  const [text, setText] = React.useState('');
  const [search, setSearch] = React.useState('');
  React.useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const {
    data = [],
    total = 0,
    isPending,
    error,
  } = usePartialList(
    resource,
    ['id', ...fields],
    {
      filter: { ...filter, ...(search && { [`${searchField}@ilike`]: search }) },
      pagination: { page: 1, perPage: SHOWN },
      sort,
    },
    { placeholderData: (previous) => previous },
  );
  const focusEntry = () => list.current?.querySelector<HTMLElement>('a')?.focus();
  const note = error
    ? t('Could not load: %{error}', { error: error.message })
    : !isPending && !data.length
      ? t('No data')
      : total > data.length
        ? t('%{count} of %{total} shown. Search to find the others.', { count: data.length, total })
        : undefined;
  return (
    <Box sx={{ width: 320, display: 'flex', flexDirection: 'column', maxHeight: 420 }}>
      <TextField
        autoFocus
        size='small'
        placeholder={t('Search %{name}', { name })}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          focusEntry();
        }}
        slotProps={{ htmlInput: { 'aria-label': t('Search %{name}', { name }) } }}
        sx={{ m: 1, flexShrink: 0 }}
      />
      {isPending ? (
        <CircularProgress size={22} aria-label={t('Loading')} sx={{ mx: 'auto', my: 2, flexShrink: 0 }} />
      ) : null}
      <MenuList ref={list} dense disablePadding sx={{ overflowY: 'auto', minHeight: 0 }}>
        {data.map((record) => (
          <MenuItem
            key={record.id}
            component={Link}
            to={to(record)}
            selected={String(record.id) === String(currentId)}
            onClick={(event: React.MouseEvent) => {
              onNavigate(event, to(record));
              onClose();
            }}
            sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}
          >
            {children(record)}
          </MenuItem>
        ))}
      </MenuList>
      {note ? (
        <Typography variant='caption' color={error ? 'error' : 'text.secondary'} sx={{ px: 2, py: 1, flexShrink: 0 }}>
          {note}
        </Typography>
      ) : null}
    </Box>
  );
};

/** The arrow next to a record's name in the breadcrumbs: a searchable list to change to another record. */
export const RecordSwitcher: React.FC<RecordSwitcherProps> = (props) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const label = t('Switch %{name}', { name: t(props.name) });
  return (
    <>
      <Tooltip title={label}>
        <IconButton
          size='small'
          color='inherit'
          aria-label={label}
          aria-haspopup='true'
          aria-expanded={Boolean(anchor)}
          onClick={(event) => setAnchor(event.currentTarget)}
          sx={{ p: 0.25, mr: -0.75 }}
        >
          <ArrowDropDownIcon />
        </IconButton>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <SwitcherList {...props} onClose={close} />
      </Popover>
    </>
  );
};
