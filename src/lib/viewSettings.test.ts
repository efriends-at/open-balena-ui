import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Store } from 'react-admin';
import { columnsStoreKey, keepViewSettings, perPageStoreKey } from './viewSettings';

test('signing out keeps the columns and rows per page of the views, and nothing else', () => {
  const items = new Map<string, unknown>([
    [columnsStoreKey('device'), { hidden: ['Fleet'] }],
    [perPageStoreKey('fleet devices'), 50],
    ['device.listParams', { filter: { q: 'x' } }],
    ['savedQueries.device', []],
  ]);
  const store = {
    listItems: () => Object.fromEntries(items),
    removeItem: (key: string) => void items.delete(key),
    reset: () => items.clear(),
  } as unknown as Store;

  keepViewSettings(store).reset();

  assert.deepEqual([...items.keys()], ['columns.device', 'perPage.fleet devices']);
});
