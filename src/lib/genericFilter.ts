// Generic field filter for every list ("Filter" button next to the search): conditions of the form
// field ▸ operator ▸ value, combined with AND. The fields are discovered from the records the list
// shows, so it works for every resource without per-list configuration. The conditions live in
// one list filter value (GENERIC_FILTER), which keeps them in the URL and in saved queries; the
// data provider expands them into its backend's filter syntax (expandGenericFilter).

import { t } from '../i18n';
import { compareValues } from './clientSort';

export const GENERIC_FILTER = 'conditions@generic';

export type FieldType = 'text' | 'number' | 'boolean' | 'date' | 'reference';

export interface FilterField {
  /** record field, e.g. 'device name' or 'device' */
  source: string;
  label: string;
  type: FieldType;
  /** reference fields: path to the referenced record's label, e.g. 'device/device name' */
  path?: string;
  /** path through a to-many navigation (e.g. 'release tag/value'): matches if any related record does */
  many?: boolean;
}

export type Operator = 'contains' | 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'empty' | 'notEmpty';

export interface Condition {
  field: string;
  operator: Operator;
  value?: string | number | boolean;
  /** field is a path through a to-many navigation (FilterField.many) */
  many?: boolean;
}

export type Backend = 'odata' | 'postgrest';

export const operatorLabels: Record<Operator, string> = {
  contains: 'contains',
  eq: 'is',
  ne: 'is not',
  gt: '>',
  ge: '≥',
  lt: '<',
  le: '≤',
  empty: 'is empty',
  notEmpty: 'is not empty',
};

/** Operators offered for a field type; the first is the default. */
export const operatorsFor = (type: FieldType, many = false): Operator[] => {
  if (many) return ['contains'];
  switch (type) {
    case 'number':
      return ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'empty', 'notEmpty'];
    case 'boolean':
      return ['eq', 'ne'];
    case 'date':
      return ['gt', 'lt', 'empty', 'notEmpty'];
    case 'reference':
    case 'text':
    default:
      return ['contains', 'eq', 'ne', 'empty', 'notEmpty'];
  }
};

export const needsValue = (operator: Operator) => operator !== 'empty' && operator !== 'notEmpty';

/**
 * Label of the referenced record for foreign-key fields (OData resources only): filtering by
 * 'device' then means "device name contains ...", not "device id = 123".
 */
export const REFERENCE_LABELS: Record<string, string> = {
  'device': 'device/device name',
  'application': 'application/app name',
  'belongs to-application': 'belongs to-application/app name',
  'service': 'service/service name',
  'installs-service': 'installs-service/service name',
  'service install': 'service install/device/device name',
  'release': 'release/raw version',
  'is running-release': 'is running-release/raw version',
  'should be running-release': 'should be running-release/raw version',
  'is of-device type': 'is of-device type/slug',
  'is for-device type': 'is for-device type/slug',
  'image': 'image/id',
};

/** Resource a foreign-key field points to (for showing it as a column). */
export const REFERENCE_TARGETS: Record<string, string> = {
  'device': 'device',
  'application': 'application',
  'belongs to-application': 'application',
  'service': 'service',
  'installs-service': 'service',
  'service install': 'service install',
  'release': 'release',
  'is running-release': 'release',
  'should be running-release': 'release',
  'is of-device type': 'device type',
  'is for-device type': 'device type',
  'image': 'image',
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
// fields that are noise in a filter (OData metadata, secrets, huge blobs)
const HIDDEN = new Set(['__metadata', 'key']);
// secrets never become filter fields or columns (e.g. a device's 'api secret', a user's 'jwt secret')
const SECRET = /secret|password|token/i;

// fields with a name of their own (balenaCloud's column titles)
const FIELD_LABELS: Record<string, string> = {
  'api heartbeat state': 'Heartbeat',
  'is connected to vpn': 'VPN',
};

export const fieldLabel = (source: string) => {
  if (FIELD_LABELS[source]) return FIELD_LABELS[source];
  const text = source.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const typeOf = (source: string, value: unknown, references: boolean): FieldType | undefined => {
  if (references && REFERENCE_LABELS[source]) return 'reference';
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return ISO_DATE.test(value) ? 'date' : 'text';
  return undefined; // objects / arrays: expanded navigation, not filterable as a value
};

/**
 * Filterable fields of a resource, inferred from records (the first non-null value of a field
 * decides its type). `references`: offer foreign keys as "<label> contains ..." (OData only).
 */
export const inferFields = (records: Record<string, unknown>[], references = true): FilterField[] => {
  const types = new Map<string, FieldType>();
  for (const record of records) {
    for (const [source, value] of Object.entries(record ?? {})) {
      if (HIDDEN.has(source) || SECRET.test(source) || types.has(source)) continue;
      const type = typeOf(source, value, references);
      if (type) types.set(source, type);
    }
  }
  return [...types.entries()]
    .map(([source, type]) => ({
      source,
      label: fieldLabel(source),
      type,
      ...(type === 'reference' ? { path: REFERENCE_LABELS[source] } : {}),
    }))
    .sort((a, b) => (a.source === 'id' ? -1 : b.source === 'id' ? 1 : a.label.localeCompare(b.label)));
};

/** Keeps known fields, adds newly seen ones (lists keep their fields when a filter empties them). */
export const mergeFields = (known: FilterField[], seen: FilterField[]): FilterField[] => {
  const bySource = new Map(known.map((field) => [field.source, field]));
  for (const field of seen) if (!bySource.has(field.source)) bySource.set(field.source, field);
  return [...bySource.values()].sort((a, b) =>
    a.source === 'id' ? -1 : b.source === 'id' ? 1 : a.label.localeCompare(b.label),
  );
};

/** Converts the text typed into the value box to the field's type (undefined = invalid). */
export const parseValue = (type: FieldType, raw: string): string | number | boolean | undefined => {
  const text = raw.trim();
  if (type === 'number') {
    if (!text) return undefined;
    const n = Number(text);
    return Number.isFinite(n) ? n : undefined;
  }
  if (type === 'boolean') return text === 'true' ? true : text === 'false' ? false : undefined;
  if (type === 'date') return /^\d{4}-\d{2}-\d{2}/.test(text) ? text : undefined;
  return text ? raw : undefined;
};

export const isComplete = (condition: Condition) =>
  !!condition.field && (!needsValue(condition.operator) || condition.value !== undefined);

/** Conditions stored in a list's filter values (tolerates garbage from hand-edited URLs). */
export const readConditions = (filterValues: Record<string, unknown> | undefined): Condition[] => {
  const raw = filterValues?.[GENERIC_FILTER];
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (c): c is Condition =>
      !!c &&
      typeof c === 'object' &&
      typeof c.field === 'string' &&
      typeof c.operator === 'string' &&
      c.operator in operatorLabels,
  );
};

/** Filter values with the given conditions (removes the key when there are none). */
export const writeConditions = (
  filterValues: Record<string, unknown> | undefined,
  conditions: Condition[],
): Record<string, unknown> => {
  const next = { ...(filterValues ?? {}) };
  const complete = conditions.filter(isComplete);
  if (complete.length) next[GENERIC_FILTER] = complete;
  else delete next[GENERIC_FILTER];
  return next;
};

/** Chip text, e.g. "Device name contains P01" / "Value is empty". */
export const conditionLabel = (condition: Condition, fields: FilterField[] = []): string => {
  const field = fields.find((f) => f.source === condition.field);
  const name = t(field?.label ?? fieldLabel(condition.field));
  const op = t(operatorLabels[condition.operator]);
  return needsValue(condition.operator) ? `${name} ${op} ${String(condition.value)}` : `${name} ${op}`;
};

const odataOperator: Record<Operator, string> = {
  contains: 'ilike',
  eq: 'eq',
  ne: 'ne',
  gt: 'gt',
  ge: 'ge',
  lt: 'lt',
  le: 'le',
  empty: 'eq',
  notEmpty: 'ne',
};

const postgrestOperator: Record<Operator, string> = {
  contains: 'ilike',
  eq: 'eq',
  ne: 'neq',
  gt: 'gt',
  ge: 'gte',
  lt: 'lt',
  le: 'lte',
  empty: 'is',
  notEmpty: 'not.is',
};

/**
 * Replaces the generic conditions in a list filter by backend filter keys, AND-combined with the
 * other filters. OData: `'<field>@generic': { <op>: value }` (field may be a reference path);
 * PostgREST: `'<field>@<op>': value`. Two conditions with the same field and operator: the last wins.
 */
export const expandGenericFilter = (
  filter: Record<string, unknown> | undefined,
  backend: Backend,
): Record<string, unknown> | undefined => {
  if (!filter || !(GENERIC_FILTER in filter)) return filter;
  const { [GENERIC_FILTER]: _conditions, ...rest } = filter;
  const next: Record<string, unknown> = rest;
  for (const c of readConditions(filter).filter(isComplete)) {
    // to-many path: "any related record contains ..." (the search syntax, see buildODataFilter)
    if (c.many) {
      if (backend === 'odata' && c.operator === 'contains' && typeof c.value === 'string') {
        next[`#${c.field}@ilike`] = c.value;
      }
      continue;
    }
    // "empty" on a reference means no referenced record: compare the key itself
    const reference = REFERENCE_LABELS[c.field];
    const usePath = backend === 'odata' && reference && needsValue(c.operator) && typeof c.value === 'string';
    const field = usePath ? reference : c.field;
    const value = needsValue(c.operator) ? c.value : null;
    if (backend === 'odata') {
      const key = `${field}@generic`;
      next[key] = { ...((next[key] as Record<string, unknown>) ?? {}), [odataOperator[c.operator]]: value };
    } else {
      next[`${field}@${postgrestOperator[c.operator]}`] = value === null ? 'null' : value;
    }
  }
  return next;
};

const isEmpty = (value: unknown) => value === null || value === undefined || value === '';

const matchesCondition = (row: Record<string, unknown>, { field, operator, value }: Condition): boolean => {
  const actual = row[field];
  switch (operator) {
    case 'empty':
      return isEmpty(actual);
    case 'notEmpty':
      return !isEmpty(actual);
    case 'contains':
      return containsText(actual, String(value));
    case 'eq':
      return String(actual ?? '') === String(value);
    case 'ne':
      return String(actual ?? '') !== String(value);
    default: {
      if (isEmpty(actual)) return false;
      const order = compareValues(actual, value);
      return operator === 'gt'
        ? order > 0
        : operator === 'ge'
          ? order >= 0
          : operator === 'lt'
            ? order < 0
            : order <= 0;
    }
  }
};

const containsText = (value: unknown, text: string) =>
  String(value ?? '')
    .toLowerCase()
    .includes(text.toLowerCase());

/**
 * A list filter applied in the browser, for rows no backend query returns as they are: the search
 * box (`#<field>,<field>@ilike`: every word in any of the fields) and the generic conditions.
 */
export const matchesListFilter = (row: Record<string, unknown>, filter: Record<string, unknown> = {}): boolean =>
  readConditions(filter)
    .filter(isComplete)
    .every((condition) => matchesCondition(row, condition)) &&
  Object.entries(filter).every(([key, value]) => {
    if (!key.startsWith('#') || typeof value !== 'string') return true;
    const fields = key.slice(1).split('@')[0].split(',');
    const words = value.trim().split(/\s+/).filter(Boolean);
    return words.every((word) => fields.some((field) => containsText(row[field], word)));
  });

/**
 * Whether a filter control is pointless right now: the list is (finally) empty and the control has
 * no active value of its own. A control with an active value stays usable, so it can be removed.
 */
export const pointlessWhenEmpty = (list: { total?: number; isPending?: boolean }, active: boolean): boolean =>
  !list.isPending && list.total === 0 && !active;
