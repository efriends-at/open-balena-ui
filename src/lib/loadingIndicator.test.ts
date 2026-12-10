import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextManualRefresh } from './loadingIndicator';

test('a clicked refresh spins until its fetches are done', () => {
  let s = nextManualRefresh('requested', 0);
  assert.equal(s, 'requested'); // fetches not started yet
  s = nextManualRefresh(s, 4);
  assert.equal(s, 'fetching');
  s = nextManualRefresh(s, 1);
  assert.equal(s, 'fetching');
  s = nextManualRefresh(s, 0);
  assert.equal(s, 'idle');
});

test('polling and view switches never start the spinner', () => {
  assert.equal(nextManualRefresh('idle', 5), 'idle');
  assert.equal(nextManualRefresh('idle', 0), 'idle');
});
