import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMegabytes, usageLevel } from './deviceUsage';

test('usageLevel colours by load', () => {
  assert.equal(usageLevel('cpu', 29), 'ok');
  assert.equal(usageLevel('memory', 77), 'warning');
  assert.equal(usageLevel('storage', 96), 'critical');
  assert.equal(usageLevel('temperature', 49), 'ok');
  assert.equal(usageLevel('temperature', 82), 'critical');
  assert.equal(usageLevel('cpu', undefined), 'ok');
});

test('formatMegabytes', () => {
  assert.equal(formatMegabytes(361), '361 MB');
  assert.equal(formatMegabytes(1700), '1.7 GB');
  assert.equal(formatMegabytes(13800), '13.8 GB');
  assert.equal(formatMegabytes(null), '—');
});
