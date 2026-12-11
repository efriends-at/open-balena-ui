import assert from 'node:assert/strict';
import test from 'node:test';
import { notReportedHint, versionState } from './deviceVersionDisplay';

test('version state: unreported is not pending; pending only for a newer target', () => {
  assert.equal(versionState('', '18.2.2'), 'unreported');
  assert.equal(versionState('', ''), 'unreported');
  assert.equal(versionState('17.0.0', '18.2.2'), 'pending');
  assert.equal(versionState('20.1.0', '18.2.2'), 'current');
  assert.equal(versionState('20.1.0', '20.1.0'), 'current');
  assert.equal(versionState('20.1.0', ''), 'current');
});

test('hint names the target if there is one', () => {
  assert.match(notReportedHint('Supervisor', '18.2.2'), /Supervisor version.*target 18\.2\.2/);
  assert.doesNotMatch(notReportedHint('Host OS', ''), /target/);
});
