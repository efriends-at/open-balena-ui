import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDocumentTitle, parseAdminRoute, recordDisplayName, resourceTitle, routeTitle } from './documentTitle';

const resources = ['device', 'application environment variable', 'release'];

test('routes map to dashboard, resource views or other pages', () => {
  assert.deepEqual(parseAdminRoute('/', resources), { kind: 'dashboard' });
  assert.deepEqual(parseAdminRoute('/device', resources), { kind: 'resource', resource: 'device', view: 'list' });
  assert.deepEqual(parseAdminRoute('/application%20environment%20variable/create', resources), {
    kind: 'resource',
    resource: 'application environment variable',
    view: 'create',
  });
  assert.deepEqual(parseAdminRoute('/release/12', resources), {
    kind: 'resource',
    resource: 'release',
    view: 'edit',
    id: '12',
  });
  assert.deepEqual(parseAdminRoute('/release/12/show/1', resources), {
    kind: 'resource',
    resource: 'release',
    view: 'show',
    id: '12',
  });
  assert.deepEqual(parseAdminRoute('/devices/abc/summary', resources), { kind: 'other' });
});

test('menu labels get their group only where needed', () => {
  assert.equal(resourceTitle('Devices', 'Devices'), 'Devices');
  assert.equal(resourceTitle('Environment Vars', 'Fleets'), 'Fleets › Environment Vars');
  assert.equal(resourceTitle('Releases'), 'Releases');
});

test('records are named by the field people know them by', () => {
  assert.equal(recordDisplayName({ 'id': 1, 'device name': 'P01_3001453', 'uuid': 'af67' }), 'P01_3001453');
  assert.equal(recordDisplayName({ 'id': 2, 'app name': 'dev01' }), 'dev01');
  assert.equal(recordDisplayName({ 'id': 3, 'raw version': '1.0.0+rev5' }), '1.0.0+rev5');
  assert.equal(recordDisplayName({ id: 4 }), undefined);
  assert.equal(recordDisplayName(null), undefined);
});

test('window titles end in the app name', () => {
  assert.equal(formatDocumentTitle('P01_3001453'), 'P01_3001453 - openBalena');
  assert.equal(formatDocumentTitle(undefined, ''), 'openBalena');
  assert.equal(routeTitle({ kind: 'dashboard' }, undefined, undefined), 'System › Status - openBalena');
  assert.equal(
    routeTitle({ kind: 'resource', resource: 'device', view: 'list' }, 'Devices', undefined),
    'Devices - openBalena',
  );
  assert.equal(
    routeTitle({ kind: 'resource', resource: 'device', view: 'create' }, 'Fleets › Tags', undefined),
    'Fleets › Tags › Create - openBalena',
  );
  assert.equal(
    routeTitle({ kind: 'resource', resource: 'application', view: 'edit', id: '10' }, 'Fleets', {
      'app name': 'dev01',
    }),
    'dev01 › Edit - openBalena',
  );
  assert.equal(
    routeTitle({ kind: 'resource', resource: 'image', view: 'show', id: '7' }, 'Images', undefined),
    'Images #7 - openBalena',
  );
  assert.equal(routeTitle({ kind: 'other' }, undefined, undefined), 'openBalena');
});
