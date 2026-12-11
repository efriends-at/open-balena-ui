import assert from 'node:assert/strict';
import test from 'node:test';
import type { FilterField } from './genericFilter';
import {
  arrangeColumns,
  columnFilterFields,
  columnLabel,
  extraColumns,
  isColumnVisible,
  moveColumn,
  toggleColumn,
  uniqueKeys,
  type ColumnSpec,
} from './listColumns';

const col = (key: string, extra: Partial<ColumnSpec> = {}): ColumnSpec => ({
  key,
  label: key,
  covers: [],
  filterable: false,
  ...extra,
});

const inferred: FilterField[] = [
  { source: 'id', label: 'Id', type: 'number' },
  {
    source: 'belongs to-application',
    label: 'Belongs to application',
    type: 'reference',
    path: 'belongs to-application/app name',
  },
  { source: 'commit', label: 'Commit', type: 'text' },
  { source: 'created at', label: 'Created at', type: 'date' },
  { source: 'is final', label: 'Is final', type: 'boolean' },
];

// the release list's declared columns, as describeColumns builds them
const declared: ColumnSpec[] = [
  col('Fleet', {
    path: 'belongs to-application/app name',
    type: 'text',
    covers: ['belongs to-application'],
    filterable: true,
  }),
  col('Type', { covers: ['belongs to-application'] }),
  col('Date', { source: 'created at', covers: ['created at'], filterable: true }),
  col('Tags', { path: 'release tag/value', many: true, filterable: true }),
  col('#4', { label: '', fixed: true }),
];

test('unique keys: repeated labels get a counter', () => {
  assert.deepEqual(uniqueKeys(['Name', 'Value', 'Name', 'Name']), ['Name', 'Value', 'Name (2)', 'Name (3)']);
});

test('column labels: string label, else the source as words, else empty (action column)', () => {
  assert.equal(columnLabel('Fleet', 'belongs to-application'), 'Fleet');
  assert.equal(columnLabel(undefined, 'created at'), 'Created at');
  assert.equal(columnLabel(false, undefined), '');
});

test('extra columns: every inferred field no declared column covers', () => {
  const extras = extraColumns(inferred, declared);
  assert.deepEqual(
    extras.map((c) => c.key),
    ['field:id', 'field:commit', 'field:is final'],
  );
  assert.ok(extras.every((c) => c.extra && c.filterable));
});

test('visibility: declared shown unless hidden, extras hidden unless shown, fixed always', () => {
  const extra = col('field:commit', { extra: true });
  assert.equal(isColumnVisible(declared[0], undefined), true);
  assert.equal(isColumnVisible(declared[0], { hidden: ['Fleet'] }), false);
  assert.equal(isColumnVisible(extra, {}), false);
  assert.equal(isColumnVisible(extra, { shown: ['field:commit'] }), true);
  assert.equal(isColumnVisible(declared[4], { hidden: ['#4'] }), true);
});

test('toggle: flips the column in the list that applies to it', () => {
  const extra = col('field:commit', { extra: true });
  let prefs = toggleColumn(undefined, declared[0]);
  assert.deepEqual(prefs, { hidden: ['Fleet'] });
  prefs = toggleColumn(prefs, extra);
  assert.deepEqual(prefs, { hidden: ['Fleet'], shown: ['field:commit'] });
  prefs = toggleColumn(prefs, declared[0]);
  assert.deepEqual(prefs, { hidden: [], shown: ['field:commit'] });
});

test('arrange: stored order first, stale and repeated keys dropped', () => {
  const columns = [col('A'), col('B'), col('C')];
  assert.deepEqual(
    arrangeColumns(columns, ['C', 'A', 'gone', 'C', 'B']).map((c) => c.key),
    ['C', 'A', 'B'],
  );
  assert.deepEqual(
    arrangeColumns(columns).map((c) => c.key),
    ['A', 'B', 'C'],
  );
});

test('arrange: a column the stored order does not know goes right after its natural predecessor', () => {
  // D is new (e.g. an extra column seen for the first time): after C, wherever the user put C
  assert.deepEqual(
    arrangeColumns([col('A'), col('B'), col('C'), col('D')], ['C', 'A', 'B']).map((c) => c.key),
    ['C', 'D', 'A', 'B'],
  );
  // a new first column goes first
  assert.deepEqual(
    arrangeColumns([col('N'), col('A'), col('B')], ['B', 'A']).map((c) => c.key),
    ['N', 'B', 'A'],
  );
});

test('move: drag from one position to another', () => {
  assert.deepEqual(moveColumn(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveColumn(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveColumn(['a', 'b'], 0, 5), ['a', 'b']);
});

test('filter fields: filterable columns in column order under the column labels', () => {
  const columns = [...declared, ...extraColumns(inferred, declared)];
  const fields = columnFilterFields(columns, inferred);
  assert.deepEqual(
    fields.map((f) => [f.source, f.label, f.type]),
    [
      ['belongs to-application/app name', 'Fleet', 'text'],
      ['created at', 'Date', 'date'],
      ['release tag/value', 'Tags', 'text'],
      ['id', 'Id', 'number'],
      ['commit', 'Commit', 'text'],
      ['is final', 'Is final', 'boolean'],
    ],
  );
  assert.equal(fields.find((f) => f.label === 'Tags')?.many, true);
  // the raw foreign key is covered by the Fleet column: not offered twice
  assert.ok(!fields.some((f) => f.source === 'belongs to-application'));
});

test('filter fields: a plain column keeps the reference path of its inferred field', () => {
  const fields = columnFilterFields(
    [
      col('Current Release', {
        source: 'belongs to-application',
        covers: ['belongs to-application'],
        filterable: true,
      }),
    ],
    inferred,
  );
  assert.deepEqual(fields, [
    {
      source: 'belongs to-application',
      label: 'Current Release',
      type: 'reference',
      path: 'belongs to-application/app name',
    },
  ]);
});

test('filter fields: a declared column whose field the records never carried is skipped', () => {
  assert.deepEqual(
    columnFilterFields([col('Ghost', { source: 'ghost', covers: ['ghost'], filterable: true })], inferred),
    [],
  );
});
