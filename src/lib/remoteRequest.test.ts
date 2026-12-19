import assert from 'node:assert/strict';
import test from 'node:test';
import { ndjsonLines } from './remoteRequest';

test('ndjson lines are split across chunks and the last partial line waits for the next chunk', () => {
  const first = ndjsonLines('', '{"a":1}\n{"b":', false);
  assert.deepEqual(first, { lines: ['{"a":1}'], pending: '{"b":' });
  const second = ndjsonLines(first.pending, '2}\n\n', false);
  assert.deepEqual(second, { lines: ['{"b":2}'], pending: '' });
  assert.deepEqual(ndjsonLines('{"c":3}', '', true), { lines: ['{"c":3}'], pending: '' });
});
