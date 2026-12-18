import * as React from 'react';
import { useListContext } from 'react-admin';
import { FilterChips } from './FilterChipsSlot';
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import FilterListIcon from '@mui/icons-material/FilterList';
import {
  conditionLabel,
  fieldLabel,
  needsValue,
  operatorLabels,
  operatorsFor,
  parseValue,
  pointlessWhenEmpty,
  readConditions,
  writeConditions,
  type Condition,
  type FilterField,
  type Operator,
} from '../lib/genericFilter';
import { columnFilterFields, isColumnVisible, type ColumnSpec } from '../lib/listColumns';
import { useListColumns } from './ListColumns';

// "Filter" button + active condition chips for every list (added by AppList). The dialog edits a
// list of field ▸ operator ▸ value conditions; the fields come from the records the list shows.

interface Draft {
  field: string;
  operator: Operator;
  /** what is typed in the value box */
  text: string;
}

const toDraft = (condition: Condition): Draft => ({
  field: condition.field,
  operator: condition.operator,
  text: condition.value === undefined ? '' : String(condition.value),
});

const fieldOf = (fields: FilterField[], source: string): FilterField =>
  fields.find((f) => f.source === source) ?? { source, label: fieldLabel(source), type: 'text' };

interface FieldOption extends FilterField {
  /** autocomplete group: whether the column is shown in the list */
  group?: string;
}

/**
 * Fields offered by the dialog. With the list's columns: the filterable columns (shown ones first,
 * then the hidden ones, each in column order) under the column labels. Without (lists that are no
 * Datagrid): the fields inferred from the records. Fields of stored conditions stay selectable.
 */
const useFields = (resource: string, declared: ColumnSpec[] | undefined, conditions: Condition[]): FieldOption[] => {
  const { columns, fields: seen, prefs } = useListColumns(declared, resource);
  const options: FieldOption[] = React.useMemo(() => {
    if (!declared) return seen;
    const visible = new Set(columns.filter((c) => isColumnVisible(c, prefs)).map((c) => c.key));
    const shown = columnFilterFields(
      columns.filter((c) => visible.has(c.key)),
      seen,
    ).map((f) => ({ ...f, group: 'Shown columns' }));
    const hidden = columnFilterFields(
      columns.filter((c) => !visible.has(c.key)),
      seen,
    )
      .filter((f) => !shown.some((s) => s.source === f.source))
      .map((f) => ({ ...f, group: 'Hidden columns' }));
    return [...shown, ...hidden];
  }, [declared, columns, seen, prefs]);
  const missing = conditions
    .filter((c) => !options.some((o) => o.source === c.field))
    .map((c) => ({ ...fieldOf(seen, c.field), ...(declared ? { group: 'Hidden columns' } : {}) }));
  return [...options, ...missing];
};

const ValueInput: React.FC<{ field: FilterField; draft: Draft; onChange: (text: string) => void }> = ({
  field,
  draft,
  onChange,
}) => {
  if (!needsValue(draft.operator)) return <Box sx={{ flex: 1 }} />;
  if (field.type === 'boolean') {
    return (
      <TextField
        select
        size='small'
        label='Value'
        value={draft.text}
        SelectProps={{ size: 'small' }}
        onChange={(e) => onChange(e.target.value)}
        sx={{ flex: 1 }}
      >
        <MenuItem value='true'>true</MenuItem>
        <MenuItem value='false'>false</MenuItem>
      </TextField>
    );
  }
  const invalid = draft.text !== '' && parseValue(field.type, draft.text) === undefined;
  return (
    <TextField
      size='small'
      label={field.type === 'reference' ? `${fieldLabel(field.path?.split('/').pop() ?? 'name')}` : 'Value'}
      type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'}
      value={draft.text}
      error={invalid}
      onChange={(e) => onChange(e.target.value)}
      InputLabelProps={field.type === 'date' ? { shrink: true } : undefined}
      sx={{ flex: 1 }}
    />
  );
};

// buttons as high as the dialog's small inputs (the theme's small button is 28px)
const compactButton = { height: 32, px: 1.5, fontSize: 13 } as const;

const FilterDialog: React.FC<{
  open: boolean;
  title: string;
  fields: FieldOption[];
  conditions: Condition[];
  onClose: () => void;
  onApply: (conditions: Condition[]) => void;
}> = ({ open, title, fields, conditions, onClose, onApply }) => {
  const [drafts, setDrafts] = React.useState<Draft[]>([]);
  React.useEffect(() => {
    if (open) setDrafts(conditions.length ? conditions.map(toDraft) : [{ field: '', operator: 'contains', text: '' }]);
  }, [open, conditions]);

  const update = (index: number, patch: Partial<Draft>) =>
    setDrafts((current) => current.map((d, i) => (i === index ? { ...d, ...patch } : d)));

  const toConditions = (): Condition[] =>
    drafts.flatMap((d): Condition[] => {
      if (!d.field) return [];
      const field = fieldOf(fields, d.field);
      const many = field.many ? { many: true } : {};
      if (!needsValue(d.operator)) return [{ field: d.field, operator: d.operator, ...many }];
      const value = parseValue(field.type, d.text);
      return value === undefined ? [] : [{ field: d.field, operator: d.operator, value, ...many }];
    });

  return (
    <Dialog open={open} onClose={onClose} maxWidth='md' fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center' }}>
        {title}
        <Box sx={{ flex: 1 }} />
        <IconButton aria-label='close' onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
          All conditions must match. The fields are the list's columns (hidden ones too, see the column button in the
          table header); reference columns such as Device or Fleet compare the name of the referenced record.
        </Typography>
        {drafts.map((draft, index) => {
          const field = fieldOf(fields, draft.field);
          const operators = operatorsFor(field.type, field.many);
          return (
            <Box key={index} sx={{ display: 'flex', gap: 1, alignItems: 'flex-end', mb: 2 }}>
              <Autocomplete
                size='small'
                options={fields}
                groupBy={fields.some((f) => f.group) ? (option) => (option as FieldOption).group ?? '' : undefined}
                value={draft.field ? field : null}
                getOptionLabel={(option) => option.label}
                isOptionEqualToValue={(a, b) => a.source === b.source}
                onChange={(_, option) => {
                  const nextOperators = operatorsFor(option?.type ?? 'text', option?.many);
                  update(index, {
                    field: option?.source ?? '',
                    operator: nextOperators.includes(draft.operator) ? draft.operator : nextOperators[0],
                    text: option?.type === field.type ? draft.text : '',
                  });
                }}
                renderInput={(params) => <TextField {...params} label='Field' />}
                sx={{ flex: 1.2 }}
              />
              <TextField
                select
                size='small'
                label='Operator'
                value={draft.operator}
                onChange={(e) => update(index, { operator: e.target.value as Operator })}
                // the theme's Select default (medium) would make it taller than the other inputs
                SelectProps={{ size: 'small' }}
                sx={{ width: 150 }}
              >
                {operators.map((op) => (
                  <MenuItem key={op} value={op}>
                    {operatorLabels[op]}
                  </MenuItem>
                ))}
              </TextField>
              <ValueInput field={field} draft={draft} onChange={(text) => update(index, { text })} />
              <IconButton
                aria-label='remove condition'
                sx={{ height: 32, width: 32 }}
                onClick={() => setDrafts((current) => current.filter((_, i) => i !== index))}
              >
                <CloseIcon fontSize='small' />
              </IconButton>
            </Box>
          );
        })}
        <Button
          size='small'
          variant='outlined'
          startIcon={<AddIcon />}
          sx={compactButton}
          onClick={() => setDrafts((current) => [...current, { field: '', operator: 'contains', text: '' }])}
        >
          Add condition
        </Button>
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2 }}>
        {/* same height as the condition inputs (size small, 32px) */}
        <Button variant='outlined' sx={compactButton} onClick={() => onApply([])}>
          Reset
        </Button>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button variant='outlined' sx={compactButton} onClick={onClose}>
            Cancel
          </Button>
          <Button size='small' sx={compactButton} variant='contained' onClick={() => onApply(toConditions())}>
            Apply filters
          </Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export const GenericFilter: React.FC<{
  source?: string;
  alwaysOn?: boolean;
  label?: string;
  title?: string;
  /** the list's declared columns (AppList): the dialog offers these, plus the hidden field columns */
  columns?: ColumnSpec[];
}> = ({ label = 'Filter', title, columns }) => {
  const { filterValues, setFilters, total, isPending, resource, defaultTitle } = useListContext() as ReturnType<
    typeof useListContext
  > & { defaultTitle?: string };
  const [open, setOpen] = React.useState(false);
  const conditions = React.useMemo(() => readConditions(filterValues), [filterValues]);
  const fields = useFields(resource, columns, conditions);

  const apply = (next: Condition[]) => {
    setFilters(writeConditions(filterValues, next), undefined, false);
    setOpen(false);
  };

  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
      <Button
        variant='outlined'
        size='small'
        startIcon={<FilterListIcon />}
        color={conditions.length ? 'primary' : 'inherit'}
        disabled={pointlessWhenEmpty({ total, isPending }, conditions.length > 0)}
        onClick={() => setOpen(true)}
      >
        {label}
        {conditions.length ? ` (${conditions.length})` : ''}
      </Button>
      <FilterChips>
        {conditions.map((condition, index) => (
          <Chip
            key={`${condition.field}-${condition.operator}-${index}`}
            size='small'
            label={conditionLabel(condition, fields)}
            onClick={() => setOpen(true)}
            onDelete={() => apply(conditions.filter((_, i) => i !== index))}
          />
        ))}
      </FilterChips>
      <FilterDialog
        open={open}
        title={title ?? `Filter ${defaultTitle ?? fieldLabel(resource)}`}
        fields={fields}
        conditions={conditions}
        onClose={() => setOpen(false)}
        onApply={apply}
      />
    </Box>
  );
};

export default GenericFilter;
