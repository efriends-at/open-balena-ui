import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { DeviceUpdateProgress } from '../ui/DeviceUpdateProgress';

const render = (activities: React.ComponentProps<typeof DeviceUpdateProgress>['activities']) =>
  renderToString(React.createElement(DeviceUpdateProgress, { activities })).replace(/<!-- -->/g, '');

test('status progress renders one labelled bar per running update', () => {
  const html = render([
    { kind: 'supervisor', label: 'Supervisor', stage: 'Downloading', progress: 20 },
    { kind: 'release', label: 'Release', stage: 'Installing' },
  ]);
  assert.match(html, /Supervisor: Downloading · 20%/);
  assert.match(html, /aria-label="Supervisor update progress"/);
  assert.match(html, /aria-valuenow="20"/);
  assert.match(html, /Release: Installing</);
  assert.match(html, /aria-label="Release update progress"/);
  assert.match(html, /MuiLinearProgress-indeterminate/);
});

test('status progress renders nothing without running updates', () => {
  assert.equal(render([]), '');
});
