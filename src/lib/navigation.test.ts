import assert from 'node:assert/strict';
import test from 'node:test';
import { detailPageOf, deviceTabs, deviceUrl, fleetTabs, fleetUrl, openTabLabel } from './detailPages';
import { listCrumbs, listTabsOf, menuGroupsOf, resourceLabel, startPageCrumbs, type Definitions } from './navigation';

const definitions: Definitions = Object.fromEntries(
  [
    { name: 'menu-fleet', options: { label: 'Fleets', isMenuParent: true, menuRoute: 'application' } },
    { name: 'application', options: { label: 'Fleets', menuLabel: 'All Fleets', menuParent: 'menu-fleet' } },
    { name: 'application tag', options: { label: 'Tags', tabOf: 'application' } },
    { name: 'device', options: { label: 'Devices', menuLabel: 'All Devices', menuParent: 'menu-fleet' } },
    { name: 'device tag', options: { label: 'Tags', tabOf: 'device' } },
    { name: 'menu-status', options: { label: 'Status', isStartPage: true } },
    { name: 'menu-system', options: { label: 'System', isMenuParent: true } },
    { name: 'menu-software', options: { label: 'Software', isMenuParent: true, menuParent: 'menu-system' } },
    { name: 'release', options: { label: 'Releases', menuParent: 'menu-software' } },
    { name: 'release tag', options: { label: 'Tags', tabOf: 'release' } },
    { name: 'balena-os', options: { label: 'BalenaOS', menuParent: 'menu-software' } },
  ].map((definition) => [definition.name, definition]),
);

const labels = (name: string) => listCrumbs(definitions, name).map(({ label }) => label);

test('the breadcrumbs of a list follow the menu', () => {
  assert.deepEqual(labels('application'), ['Fleets']);
  assert.deepEqual(labels('application tag'), ['Fleets', 'Tags']);
  assert.deepEqual(labels('device'), ['Fleets', 'All Devices']);
  assert.deepEqual(labels('device tag'), ['Fleets', 'All Devices', 'Tags']);
  assert.deepEqual(listCrumbs(definitions, 'release tag'), [
    { label: 'System' },
    { label: 'Software' },
    { label: 'Releases', to: '/release' },
    { label: 'Tags', to: '/release%20tag' },
  ]);
  assert.deepEqual(startPageCrumbs(definitions), [{ label: 'Status', to: '/' }]);
});

test('a tab belongs to the menu groups of its list', () => {
  assert.deepEqual(menuGroupsOf(definitions, 'release tag'), ['menu-system', 'menu-software']);
  assert.deepEqual(menuGroupsOf(definitions, 'device'), ['menu-fleet']);
  assert.deepEqual(listTabsOf(definitions, 'device tag'), listTabsOf(definitions, 'device'));
  assert.deepEqual(
    listTabsOf(definitions, 'device').map(({ label }) => label),
    ['Devices', 'Tags'],
  );
  assert.deepEqual(listTabsOf(definitions, 'balena-os'), []);
});

test('titles name the list of a tab, not the menu group', () => {
  assert.equal(resourceLabel(definitions, 'device tag'), 'Devices › Tags');
  assert.equal(resourceLabel(definitions, 'release'), 'Releases');
});

test('record pages are recognized with their tab', () => {
  assert.deepEqual(detailPageOf(fleetUrl(10)), { resource: 'application', key: '10', tab: undefined });
  assert.deepEqual(detailPageOf(fleetUrl(10, 'devices')), { resource: 'application', key: '10', tab: 'devices' });
  assert.deepEqual(detailPageOf(deviceUrl('abc', '2')), { resource: 'device', key: 'abc', tab: '2' });
  assert.deepEqual(detailPageOf('/release/7/show'), { resource: 'release', key: '7', tab: undefined });
  assert.equal(detailPageOf('/application/10'), undefined);
  assert.equal(detailPageOf('/device'), undefined);
});

test('the tabs keep their older addresses', () => {
  assert.equal(openTabLabel(fleetTabs, '2'), 'Env Vars');
  assert.equal(openTabLabel(deviceTabs, '3'), 'Tags');
  assert.equal(openTabLabel(fleetTabs, undefined), undefined);
});
