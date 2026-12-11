import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseVersionLabel } from './releaseVersion';

test('raw version from the API is used as is (dev01 release on PRD)', () => {
  assert.equal(
    releaseVersionLabel({ 'raw version': '1.0.0+rev2', 'semver major': 1, 'revision': 2, 'semver build': '' }),
    '1.0.0+rev2',
  );
});

test('without raw version: semver parts plus the revision counter', () => {
  assert.equal(
    releaseVersionLabel({ 'semver major': 1, 'semver minor': 0, 'semver patch': 0, 'revision': 2 }),
    '1.0.0+rev2',
  );
  assert.equal(
    releaseVersionLabel({ 'semver major': 1, 'semver minor': 2, 'semver patch': 3, 'revision': 0 }),
    '1.2.3',
  );
  // older APIs name the counter 'semver revision'
  assert.equal(releaseVersionLabel({ 'semver major': 2, 'semver revision': 1 }), '2.0.0+rev1');
});

test('prerelease / build; a revision already in the build part is not repeated', () => {
  assert.equal(
    releaseVersionLabel({ 'semver major': 1, 'semver prerelease': 'beta.1', 'revision': 1 }),
    '1.0.0-beta.1+rev1',
  );
  assert.equal(
    releaseVersionLabel({
      'semver major': 9,
      'semver minor': 3,
      'semver patch': 3,
      'semver build': 'rev1',
      'revision': 1,
    }),
    '9.3.3+rev1',
  );
  assert.equal(releaseVersionLabel({}), '0.0.0');
});
