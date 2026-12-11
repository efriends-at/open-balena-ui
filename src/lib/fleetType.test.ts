import assert from 'node:assert/strict';
import test from 'node:test';
import { buildODataFilter } from '../dataProvider/odataDataProvider';
import { FLEET_TYPE_FILTER, expandFleetTypeFilter, fleetTypeOf } from './fleetType';

test('fleet type from class and host flag (as on PRD)', () => {
  assert.equal(fleetTypeOf({ 'is of-class': 'fleet', 'is host': false }), 'fleet');
  assert.equal(fleetTypeOf({ 'is of-class': 'app', 'is host': true }), 'os');
  assert.equal(fleetTypeOf({ 'is of-class': 'app', 'is host': false }), 'supervisor');
  assert.equal(fleetTypeOf({ 'is of-class': 'block', 'is host': false }), 'block');
  assert.equal(fleetTypeOf({ 'is host': 1 }), 'os');
  assert.equal(fleetTypeOf(undefined), undefined);
});

test('releases: the type filter compares the release fleet', () => {
  const filter = expandFleetTypeFilter({ [FLEET_TYPE_FILTER]: 'supervisor', status: 'success' }, 'release');
  assert.deepEqual(filter, {
    'status': 'success',
    'belongs to-application/is of-class@generic': { eq: 'app' },
    'belongs to-application/is host@generic': { eq: false },
  });
  assert.equal(
    buildODataFilter(filter!),
    "(status eq 'success' and belongs_to__application/is_of__class eq 'app' and belongs_to__application/is_host eq false)",
  );
});

test('fleets: the type filter compares the fleet itself; merges with other conditions on the field', () => {
  assert.deepEqual(
    expandFleetTypeFilter({ [FLEET_TYPE_FILTER]: 'os', 'is host@generic': { ne: null } }, 'application'),
    { 'is host@generic': { ne: null, eq: true } },
  );
});

test('unknown type or resource: the key is dropped, other filters stay', () => {
  assert.deepEqual(expandFleetTypeFilter({ [FLEET_TYPE_FILTER]: 'nope', a: 1 }, 'release'), { a: 1 });
  assert.deepEqual(expandFleetTypeFilter({ [FLEET_TYPE_FILTER]: 'fleet', a: 1 }, 'device'), { a: 1 });
  const untouched = { a: 1 };
  assert.equal(expandFleetTypeFilter(untouched, 'release'), untouched);
});
