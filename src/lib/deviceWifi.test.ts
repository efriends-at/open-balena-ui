import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { isConnectionUuid, parseWifiState, splitTerse, wifiDeleteScript, wifiListScript } from './deviceWifi';

const UUID = '5d1e2f3a-1b2c-4d5e-8f90-a1b2c3d4e5f6';

test('terse fields honour escaped colons and backslashes', () => {
  assert.deepEqual(splitTerse('Cafe\\: Gast:abc:x'), ['Cafe: Gast', 'abc', 'x']);
  assert.deepEqual(splitTerse('a\\\\b::c'), ['a\\b', '', 'c']);
});

test('active WLANs and the other uplinks are read from nmcli', () => {
  const state = parseWifiState(
    [
      `Home\\: 2.4 GHz:${UUID}:802-11-wireless:wlan0:/etc/NetworkManager/system-connections/home.nmconnection`,
      'Wired connection 1:11111111-2222-3333-4444-555555555555:802-3-ethernet:eth0:/run/x',
      'resin-vpn:22222222-2222-3333-4444-555555555555:tun:resin-vpn:',
      '@@obui devices',
      'eth0:ethernet:connected',
      'wlan0:wifi:connected',
      'wwan0:gsm:disconnected',
      'balena0:bridge:connected (externally)',
    ].join('\n'),
  );
  assert.deepEqual(state.active, [
    {
      name: 'Home: 2.4 GHz',
      uuid: UUID,
      device: 'wlan0',
      filename: '/etc/NetworkManager/system-connections/home.nmconnection',
    },
  ]);
  assert.deepEqual(state.otherUplinks, [{ device: 'eth0', type: 'ethernet' }]);
});

test('a device on WLAN only has no other uplink', () => {
  const state = parseWifiState(
    `w:${UUID}:802-11-wireless:wlan0:/f\n@@obui devices\nwlan0:wifi:connected\neth0:ethernet:unavailable\n`,
  );
  assert.equal(state.active.length, 1);
  assert.deepEqual(state.otherUplinks, []);
});

test('only a connection UUID reaches the delete command; the scripts are valid shell', () => {
  assert.equal(wifiDeleteScript(UUID), `nmcli connection delete uuid ${UUID}`);
  for (const value of ['', 'wlan0', `${UUID}; reboot`, '$(id)', undefined, 42]) {
    assert.equal(isConnectionUuid(value), false, String(value));
  }
  assert.throws(() => wifiDeleteScript(`${UUID} ; reboot`));
  execFileSync('sh', ['-n', '-c', wifiListScript()]);
  execFileSync('sh', ['-n', '-c', wifiDeleteScript(UUID)]);
});
