// Column model shared by the column chooser (show / hide / reorder the columns of a list) and the
// generic field filter: every column a list declares, plus one "extra" column for every record
// field no declared column shows (hidden until the user turns it on). The filter offers exactly
// these columns, under the same labels, so "what can I filter by" and "what can I see" match.

import { fieldLabel, type FieldType, type FilterField } from './genericFilter';

export interface ColumnSpec {
  /** stable id within the list (label, else source, else position) */
  key: string;
  label: string;
  /** record field the column shows / filters by (plain columns and extras) */
  source?: string;
  /** reference columns: path to the shown field of the referenced record, e.g. 'belongs to-application/app name' */
  path?: string;
  /** filter type of a path column (plain columns: inferred from the records) */
  type?: FieldType;
  /** path goes through a to-many navigation (e.g. the tags of a release) */
  many?: boolean;
  /** record fields shown by this column: not offered again as extra columns */
  covers: string[];
  filterable: boolean;
  /** an extra column for a record field the list does not declare (hidden by default) */
  extra?: boolean;
  /** columns without label and source (row action buttons): always shown, always last */
  fixed?: boolean;
}

/** What the user changed, relative to the defaults (declared columns shown, extras hidden). */
export interface ColumnPrefs {
  order?: string[];
  /** declared columns the user hid */
  hidden?: string[];
  /** extra columns the user turned on */
  shown?: string[];
}

/** Keys made unique within a list (two columns may share a label or source). */
export const uniqueKeys = (keys: string[]): string[] => {
  const seen = new Map<string, number>();
  return keys.map((key) => {
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n ? `${key} (${n + 1})` : key;
  });
};

// Never offered: deprecated aliases of other fields ('is online' is 'is connected to vpn').
const NEVER_OFFERED = new Set(['is online']);

/** Extra columns for inferred record fields that no declared column covers. */
export const extraColumns = (fields: FilterField[], declared: ColumnSpec[]): ColumnSpec[] => {
  const covered = new Set(declared.flatMap((column) => column.covers));
  return fields
    .filter((field) => !NEVER_OFFERED.has(field.source))
    .filter((field) => !covered.has(field.source))
    .map((field) => ({
      key: `field:${field.source}`,
      label: field.label,
      source: field.source,
      type: field.type,
      covers: [field.source],
      filterable: true,
      extra: true,
    }));
};

export const isColumnVisible = (column: ColumnSpec, prefs: ColumnPrefs | undefined): boolean => {
  if (column.fixed) return true;
  return column.extra ? !!prefs?.shown?.includes(column.key) : !prefs?.hidden?.includes(column.key);
};

/**
 * Columns in the user's order. Columns the stored order does not know (new in the code, or extras
 * seen for the first time) go right after their nearest predecessor in the natural order.
 */
export const arrangeColumns = (columns: ColumnSpec[], order: string[] = []): ColumnSpec[] => {
  const byKey = new Map(columns.map((column) => [column.key, column]));
  const result = order.filter((key, index) => byKey.has(key) && order.indexOf(key) === index);
  columns.forEach((column, index) => {
    if (result.includes(column.key)) return;
    let position = 0;
    for (let j = index - 1; j >= 0; j--) {
      const at = result.indexOf(columns[j].key);
      if (at >= 0) {
        position = at + 1;
        break;
      }
    }
    result.splice(position, 0, column.key);
  });
  return result.map((key) => byKey.get(key)!);
};

export const toggleColumn = (prefs: ColumnPrefs | undefined, column: ColumnSpec): ColumnPrefs => {
  const list = column.extra ? 'shown' : 'hidden';
  const current = prefs?.[list] ?? [];
  const next = current.includes(column.key) ? current.filter((k) => k !== column.key) : [...current, column.key];
  return { ...(prefs ?? {}), [list]: next };
};

/** Order after dragging the column at `from` onto position `to` (indexes into `keys`). */
export const moveColumn = (keys: string[], from: number, to: number): string[] => {
  if (from === to || from < 0 || to < 0 || from >= keys.length || to >= keys.length) return keys;
  const next = [...keys];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
};

/**
 * Fields of the generic filter: the filterable columns in column order, under the column labels.
 * Plain columns take their type (and reference path) from the inferred field of the same source.
 */
export const columnFilterFields = (columns: ColumnSpec[], inferred: FilterField[]): FilterField[] => {
  const bySource = new Map(inferred.map((field) => [field.source, field]));
  const result: FilterField[] = [];
  const seen = new Set<string>();
  for (const column of columns) {
    if (!column.filterable) continue;
    let field: FilterField | undefined;
    if (column.path) {
      field = {
        source: column.path,
        label: column.label,
        type: column.type ?? 'text',
        ...(column.many ? { many: true } : {}),
      };
    } else if (column.source) {
      const known = bySource.get(column.source);
      // a declared column whose field the records never carried: nothing to filter
      if (!known && !column.extra) continue;
      field = { ...(known ?? { source: column.source, type: column.type ?? 'text' }), label: column.label };
    }
    if (field && !seen.has(field.source)) {
      seen.add(field.source);
      result.push(field);
    }
  }
  return result;
};

/** Label for a column from its props ('' for unlabeled action columns). */
export const columnLabel = (label: unknown, source: string | undefined): string =>
  typeof label === 'string' ? label : source ? fieldLabel(source) : '';
