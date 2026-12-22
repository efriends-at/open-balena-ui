import assert from 'node:assert/strict';
import test from 'node:test';
import { countSort, listClientSorted, parseClientSort, refSort } from './clientSort';

const provider = (tables: Record<string, any[]>) => ({
  getList: async (resource: string, params: any) => {
    let rows = tables[resource] ?? [];
    for (const [key, value] of Object.entries(params.filter ?? {})) {
      const field = key.split('@')[0];
      rows = rows.filter((row) => (Array.isArray(value) ? value.includes(row[field]) : row[field] === value));
    }
    const { page, perPage } = params.pagination;
    return { data: rows.slice((page - 1) * perPage, page * perPage), total: rows.length };
  },
  getMany: async (resource: string, params: any) => ({
    data: (tables[resource] ?? []).filter((row) => params.ids.includes(row.id)),
  }),
});

test('parseClientSort reads count and ref specs, ignores plain fields', () => {
  assert.deepEqual(parseClientSort(countSort('user-has-role', 'user')), {
    kind: 'count',
    resource: 'user-has-role',
    target: 'user',
  });
  assert.deepEqual(parseClientSort(refSort('user', 'user', 'username')), {
    kind: 'ref',
    field: 'user',
    reference: 'user',
    label: 'username',
  });
  assert.equal(parseClientSort('belongs to-application/app name'), undefined);
  assert.equal(parseClientSort(undefined), undefined);
});

test('listClientSorted sorts by the number of related records and pages', async () => {
  const dp = provider({
    'user': [{ id: 1 }, { id: 2 }, { id: 3 }],
    'user-has-role': [
      { id: 10, user: 2 },
      { id: 11, user: 2 },
      { id: 12, user: 3 },
    ],
  });
  const params = (order: 'ASC' | 'DESC', page = 1) => ({
    pagination: { page, perPage: 2 },
    sort: { field: countSort('user-has-role', 'user'), order },
    filter: {},
  });
  const desc = await listClientSorted(dp, 'user', parseClientSort(countSort('user-has-role', 'user'))!, params('DESC'));
  assert.deepEqual(
    desc.data.map((r) => r.id),
    [2, 3],
  );
  assert.equal(desc.total, 3);
  const page2 = await listClientSorted(
    dp,
    'user',
    parseClientSort(countSort('user-has-role', 'user'))!,
    params('DESC', 2),
  );
  assert.deepEqual(
    page2.data.map((r) => r.id),
    [1],
  );
});

test('listClientSorted sorts by a field of the referenced record, empty values last', async () => {
  const dp = provider({
    'user-has-public key': [
      { id: 1, user: 2 },
      { id: 2, user: 1 },
      { id: 3, user: null },
    ],
    'user': [
      { id: 1, username: 'bob' },
      { id: 2, username: 'alice' },
    ],
  });
  const sort = parseClientSort(refSort('user', 'user', 'username'))!;
  for (const [order, expected] of [
    ['ASC', [1, 2, 3]],
    ['DESC', [2, 1, 3]],
  ] as const) {
    const { data } = await listClientSorted(dp, 'user-has-public key', sort, {
      pagination: { page: 1, perPage: 10 },
      sort: { field: 'x', order },
      filter: {},
    });
    assert.deepEqual(
      data.map((r) => r.id),
      expected,
    );
  }
});

test('listClientSorted sorts by the number of related records with a value', async () => {
  const dp = provider({
    application: [{ id: 1 }, { id: 2 }, { id: 3 }],
    device: [
      { id: 10, fleet: 1, state: 'offline' },
      { id: 11, fleet: 1, state: 'offline' },
      { id: 12, fleet: 1, state: 'online' },
      { id: 13, fleet: 3, state: 'online' },
      { id: 14, fleet: 3, state: 'online' },
    ],
  });
  const field = countSort('device', 'fleet', { field: 'state', value: 'online' });
  const { data } = await listClientSorted(dp, 'application', parseClientSort(field)!, {
    pagination: { page: 1, perPage: 10 },
    sort: { field, order: 'DESC' },
    filter: {},
  });
  assert.deepEqual(
    data.map((row) => row.id),
    [3, 1, 2],
  );
});
