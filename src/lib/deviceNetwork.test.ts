import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import {
  formatBytes,
  formatRate,
  interfaceKind,
  interfaceRates,
  NetworkSampleParser,
  networkScript,
  totalRates,
  type NetworkSample,
} from './deviceNetwork';

const output = (uptime: number, eth: [number, number], vpn: [number, number]) => `@@obui tick ${uptime}
Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:  1000      10    0    0    0     0          0         0     1000      10    0    0    0     0       0          0
  eth0: ${eth[0]}  500    0    0    0     0          0         3  ${eth[1]}  400    0    0    0     0       0          0
resin-vpn: ${vpn[0]} 50 0 0 0 0 0 0 ${vpn[1]} 50 0 0 0 0 0 0
 wlan0:       0       0    0    0    0     0          0         0        0       0    0    0    0     0       0          0
@@obui state eth0 up
@@obui state resin-vpn unknown
@@obui state wlan0 down
@@obui state lo unknown
@@obui addr lo 127.0.0.1/8
@@obui addr eth0 192.168.10.196/24
@@obui addr resin-vpn 10.240.0.18/32
@@obui end
`;

const parse = (text: string): NetworkSample[] => {
  const parser = new NetworkSampleParser();
  return text
    .split('\n')
    .map((line) => parser.push(line))
    .filter((sample): sample is NetworkSample => !!sample);
};

test('the script is valid shell', () => {
  execFileSync('sh', ['-n', '-c', networkScript()]);
  assert.match(networkScript(), /cat \/proc\/net\/dev/);
});

test('samples are parsed from /proc/net/dev, operstate and ip addr', () => {
  const [sample] = parse(output(100.5, [5000, 2000], [300, 600]));
  assert.equal(sample.uptime, 100.5);
  assert.deepEqual(sample.counters.eth0, { rx: 5000, tx: 2000 });
  assert.deepEqual(sample.counters['resin-vpn'], { rx: 300, tx: 600 });
  assert.equal(sample.states.wlan0, 'down');
  assert.deepEqual(sample.addresses.eth0, ['192.168.10.196']);
  assert.equal(parse('eth0: 1 2 3 4 5 6 7 8 9\n@@obui end\n').length, 0, 'lines outside a sample are ignored');
});

test('rates come from the difference of two samples; totals leave out the VPN tunnel and internal interfaces', () => {
  const [first, second] = parse(output(100, [5000, 2000], [300, 600]) + output(102, [25000, 6000], [1300, 4600]));
  const initial = interfaceRates(first);
  assert.equal(initial.find((rate) => rate.name === 'eth0')?.rxRate, undefined);

  const rates = interfaceRates(second, first);
  assert.deepEqual(
    rates.map((rate) => rate.name),
    ['eth0', 'wlan0', 'resin-vpn', 'lo'],
  );
  const eth0 = rates[0];
  assert.equal(eth0.rxRate, 10000);
  assert.equal(eth0.txRate, 2000);
  assert.equal(eth0.up, true);
  assert.deepEqual(eth0.addresses, ['192.168.10.196']);
  assert.equal(rates[1].up, false);
  assert.equal(rates[2].up, true, 'VPN tunnels report unknown while they work');
  assert.deepEqual(totalRates(rates), { rx: 10000, tx: 2000 });
});

test('a counter reset (reboot, re-created interface) gives no rate instead of a negative one', () => {
  const [first, second] = parse(output(100, [5000, 2000], [300, 600]) + output(102, [100, 50], [300, 600]));
  const eth0 = interfaceRates(second, first).find((rate) => rate.name === 'eth0');
  assert.equal(eth0?.rxRate, undefined);
});

test('interface kinds and formatting', () => {
  assert.equal(interfaceKind('eth0'), 'ethernet');
  assert.equal(interfaceKind('enp1s0'), 'ethernet');
  assert.equal(interfaceKind('wlan0'), 'wifi');
  assert.equal(interfaceKind('wwan0'), 'cellular');
  assert.equal(interfaceKind('resin-vpn'), 'vpn');
  for (const name of ['lo', 'balena0', 'br-1a2b', 'veth12ab', 'supervisor0', 'resin-dns']) {
    assert.equal(interfaceKind(name), 'internal', name);
  }
  assert.equal(formatRate(undefined), '—');
  assert.equal(formatRate(100), '800 bit/s');
  assert.equal(formatRate(1250), '10 kbit/s');
  assert.equal(formatRate(187500), '1.5 Mbit/s');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1_800_000_000), '1.8 GB');
});
