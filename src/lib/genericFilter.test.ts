import assert from 'node:assert/strict';
import test from 'node:test';
import { buildODataFilter } from '../dataProvider/odataDataProvider';
import {
  GENERIC_FILTER,
  conditionLabel,
  expandGenericFilter,
  inferFields,
  mergeFields,
  operatorsFor,
  parseValue,
  pointlessWhenEmpty,
  readConditions,
  writeConditions,
  type Condition,
} from './genericFilter';

test('fields are inferred from records: types, references, hidden fields, id first', () => {
  const fields = inferFields([
    {
      'id': 9,
      'device': 2,
      'name': 'RESIN_SUPERVISOR_DELTA',
      'value': null,
      '__metadata': {},
      'created at': '2026-12-01T10:00:00.000Z',
    },
    { 'id': 10, 'device': 3, 'name': 'X', 'value': '1', 'is online': true, 'nested': { a: 1 } },
  ]);
  assert.deepEqual(
    fields.map((f) => [f.source, f.type, f.path]),
    [
      ['id', 'number', undefined],
      ['created at', 'date', undefined],
      ['device', 'reference', 'device/device name'],
      ['is online', 'boolean', undefined],
      ['name', 'text', undefined],
      ['value', 'text', undefined],
    ],
  );
  assert.equal(fields.find((f) => f.source === 'created at')?.label, 'Created at');
  // PostgREST resources: foreign keys stay plain numbers
  assert.equal(inferFields([{ device: 2 }], false)[0].type, 'number');
});

test('known fields survive lists that became empty, new ones are added', () => {
  const known = inferFields([{ id: 1, name: 'a' }]);
  assert.deepEqual(
    mergeFields(known, inferFields([{ value: 'x' }])).map((f) => f.source),
    ['id', 'name', 'value'],
  );
});

test('operators and value parsing follow the field type', () => {
  assert.equal(operatorsFor('text')[0], 'contains');
  assert.equal(operatorsFor('number')[0], 'eq');
  assert.deepEqual(operatorsFor('boolean'), ['eq', 'ne']);
  assert.equal(parseValue('number', '16'), 16);
  assert.equal(parseValue('number', 'abc'), undefined);
  assert.equal(parseValue('boolean', 'false'), false);
  assert.equal(parseValue('date', '2026-12-01'), '2026-12-01');
  assert.equal(parseValue('date', 'yesterday'), undefined);
  assert.equal(parseValue('text', '  '), undefined);
});

test('conditions round-trip through the list filter values; incomplete ones are dropped', () => {
  const conditions: Condition[] = [
    { field: 'name', operator: 'contains', value: 'SUPERVISOR' },
    { field: 'value', operator: 'empty' },
    { field: 'id', operator: 'gt' }, // no value: incomplete
  ];
  const filter = writeConditions({ q: 'x' }, conditions);
  assert.deepEqual(filter, { q: 'x', [GENERIC_FILTER]: conditions.slice(0, 2) });
  assert.deepEqual(readConditions(filter), conditions.slice(0, 2));
  assert.deepEqual(writeConditions(filter, []), { q: 'x' });
  assert.deepEqual(readConditions({ [GENERIC_FILTER]: [{ field: 'a', operator: 'drop table' }, 'x'] }), []);
});

test('chip labels', () => {
  const fields = inferFields([{ 'device name': 'P01', 'note': null, 'device': 1 }]);
  assert.equal(
    conditionLabel({ field: 'device name', operator: 'contains', value: 'P01' }, fields),
    'Device name contains P01',
  );
  assert.equal(conditionLabel({ field: 'note', operator: 'empty' }, fields), 'Note is empty');
  assert.equal(conditionLabel({ field: 'id', operator: 'ge', value: 3 }), 'Id ≥ 3');
});

test('OData: conditions become AND-combined clauses, references compare the label', () => {
  const filter = expandGenericFilter(
    {
      application: 10,
      [GENERIC_FILTER]: [
        { field: 'name', operator: 'contains', value: 'Delta' },
        { field: 'id', operator: 'gt', value: 3 },
        { field: 'id', operator: 'le', value: 20 },
        { field: 'device', operator: 'eq', value: "P01_3900003's" },
        { field: 'value', operator: 'notEmpty' },
        { field: 'device', operator: 'empty' },
      ],
    },
    'odata',
  ) as Record<string, unknown>;
  assert.equal(GENERIC_FILTER in filter, false);
  assert.equal(
    buildODataFilter(filter),
    "(application eq 10 and contains(tolower(name),'delta') and id gt 3 and id le 20 and " +
      "device/device_name eq 'P01_3900003''s' and value ne null and device eq null)",
  );
});

test('PostgREST: conditions become field@operator keys in its syntax', () => {
  assert.deepEqual(
    expandGenericFilter(
      {
        [GENERIC_FILTER]: [
          { field: 'username', operator: 'contains', value: 'fuchs' },
          { field: 'id', operator: 'ne', value: 1 },
          { field: 'id', operator: 'ge', value: 2 },
          { field: 'email', operator: 'empty' },
          { field: 'note', operator: 'notEmpty' },
          { field: 'device', operator: 'eq', value: 'P01' }, // no reference paths in PostgREST
        ],
      },
      'postgrest',
    ),
    {
      'username@ilike': 'fuchs',
      'id@neq': 1,
      'id@gte': 2,
      'email@is': 'null',
      'note@not.is': 'null',
      'device@eq': 'P01',
    },
  );
});

test('filters without generic conditions pass through unchanged', () => {
  const filter = { application: 1 };
  assert.equal(expandGenericFilter(filter, 'odata'), filter);
  assert.equal(expandGenericFilter(undefined, 'odata'), undefined);
});

test('filter controls are disabled only on a loaded empty list without their own active value', () => {
  assert.equal(pointlessWhenEmpty({ total: 0, isPending: false }, false), true);
  assert.equal(pointlessWhenEmpty({ total: 0, isPending: false }, true), false); // can still be removed
  assert.equal(pointlessWhenEmpty({ total: 0, isPending: true }, false), false); // still loading
  assert.equal(pointlessWhenEmpty({ total: 3, isPending: false }, false), false);
  assert.equal(pointlessWhenEmpty({ total: undefined, isPending: false }, false), false); // unknown total
});

test('to-many paths: only "contains", expanded to "any related record contains"', () => {
  assert.deepEqual(operatorsFor('text', true), ['contains']);
  const filter = expandGenericFilter(
    { [GENERIC_FILTER]: [{ field: 'release tag/value', operator: 'contains', value: 'develop', many: true }] },
    'odata',
  );
  assert.deepEqual(filter, { '#release tag/value@ilike': 'develop' });
  assert.match(buildODataFilter(filter!), /^release_tag\/any\(x0:/);
  // not expressible on PostgREST: dropped
  assert.deepEqual(
    expandGenericFilter(
      { [GENERIC_FILTER]: [{ field: 'release tag/value', operator: 'contains', value: 'x', many: true }] },
      'postgrest',
    ),
    {},
  );
});

test('secret fields are never offered (filter fields and extra columns)', () => {
  const fields = inferFields([
    { 'id': 1, 'api secret': 'x', 'jwt secret': 'y', 'password': 'z', 'token': 't', 'key': 'k' },
  ]);
  assert.deepEqual(
    fields.map((f) => f.source),
    ['id'],
  );
});
