import { t } from '../i18n';

// Live network rates of a device: the host OS prints /proc/net/dev, the interfaces' state and IPv4
// addresses every 2 s (through the host OS SSH); the dashboard turns the counter differences into rates.

const MARK = '@@obui';
export const NETWORK_INTERVAL_SECONDS = 2;
// one stream ends after this many samples (30 min); the dashboard reconnects while the panel is open
export const NETWORK_MAX_SAMPLES = 900;

export const networkScript = (): string =>
  [
    'i=0',
    `while [ $i -lt ${NETWORK_MAX_SAMPLES} ]; do`,
    `  echo "${MARK} tick $(cut -d' ' -f1 /proc/uptime)"`,
    '  cat /proc/net/dev',
    `  for f in /sys/class/net/*; do echo "${MARK} state \${f##*/} $(cat "$f/operstate" 2>/dev/null)"; done`,
    `  ip -o -4 addr show 2>/dev/null | awk '{print "${MARK} addr", $2, $4}'`,
    `  echo "${MARK} end"`,
    '  i=$((i+1))',
    `  sleep ${NETWORK_INTERVAL_SECONDS}`,
    'done',
  ].join('\n');

export interface NetworkSample {
  // seconds since boot, from /proc/uptime
  uptime: number;
  counters: Record<string, { rx: number; tx: number }>;
  states: Record<string, string>;
  addresses: Record<string, string[]>;
}

export type NetworkEvent =
  { type: 'sample'; sample: NetworkSample } | { type: 'error'; message: string } | { type: 'end' } | { type: 'ping' };

// Collects the lines of one sample; returns it when its end marker arrives.
export class NetworkSampleParser {
  private current?: NetworkSample;

  push(line: string): NetworkSample | undefined {
    const text = line.replace(/\r$/, '');
    if (text.startsWith(`${MARK} `)) {
      const [kind, name, ...rest] = text
        .slice(MARK.length + 1)
        .trim()
        .split(/\s+/);
      if (kind === 'tick') {
        this.current = { uptime: Number(name), counters: {}, states: {}, addresses: {} };
        return undefined;
      }
      const sample = this.current;
      if (!sample) return undefined;
      if (kind === 'state' && name) sample.states[name] = rest[0] ?? 'unknown';
      if (kind === 'addr' && name && rest[0]) {
        (sample.addresses[name] ??= []).push(rest[0].replace(/\/\d+$/, ''));
      }
      if (kind === 'end') {
        this.current = undefined;
        return Number.isFinite(sample.uptime) ? sample : undefined;
      }
      return undefined;
    }
    // /proc/net/dev: "  eth0: rx_bytes rx_packets ... (8 fields) tx_bytes ..."
    const match = /^\s*([^\s:]+):\s*(.*)$/.exec(text);
    if (this.current && match) {
      const fields = match[2].trim().split(/\s+/).map(Number);
      if (fields.length >= 9 && Number.isFinite(fields[0]) && Number.isFinite(fields[8])) {
        this.current.counters[match[1]] = { rx: fields[0], tx: fields[8] };
      }
    }
    return undefined;
  }
}

export type InterfaceKind = 'ethernet' | 'wifi' | 'cellular' | 'vpn' | 'internal';

export const interfaceKind = (name: string): InterfaceKind => {
  if (/^(resin-vpn|balena-vpn|tun\d|wg\d)/.test(name)) return 'vpn';
  if (/^(wlan|wlp|wl)/.test(name)) return 'wifi';
  if (/^(wwan|ppp|rmnet|cdc-wdm|usb\d)/.test(name)) return 'cellular';
  if (/^(eth|en)/.test(name)) return 'ethernet';
  return 'internal'; // lo, docker bridges, veth, balena0, supervisor0, resin-dns, ...
};

export const INTERFACE_LABEL: Record<InterfaceKind, string> = {
  ethernet: 'Ethernet',
  wifi: 'Wi-Fi',
  cellular: t('Cellular'),
  vpn: t('VPN tunnel'),
  internal: t('Internal'),
};

export interface InterfaceRate {
  name: string;
  kind: InterfaceKind;
  up: boolean;
  addresses: string[];
  // bytes per second, undefined for the first sample or after a counter reset
  rxRate?: number;
  txRate?: number;
  rxTotal: number;
  txTotal: number;
}

const ORDER: InterfaceKind[] = ['ethernet', 'wifi', 'cellular', 'vpn', 'internal'];

export const interfaceRates = (current: NetworkSample, previous?: NetworkSample): InterfaceRate[] => {
  const seconds = previous ? current.uptime - previous.uptime : 0;
  return Object.entries(current.counters)
    .map(([name, { rx, tx }]) => {
      const before = previous?.counters[name];
      const rate = (now: number, then?: number) =>
        seconds > 0 && then !== undefined && now >= then ? (now - then) / seconds : undefined;
      const state = current.states[name];
      return {
        name,
        kind: interfaceKind(name),
        // virtual interfaces often report "unknown" while they work (VPN tunnels, ppp)
        up: state === undefined || state === 'up' || state === 'unknown',
        addresses: current.addresses[name] ?? [],
        rxRate: rate(rx, before?.rx),
        txRate: rate(tx, before?.tx),
        rxTotal: rx,
        txTotal: tx,
      };
    })
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name));
};

// The device's own traffic: physical interfaces only (the VPN tunnel already runs over them).
export const totalRates = (rates: InterfaceRate[]): { rx?: number; tx?: number } => {
  const physical = rates.filter((rate) => rate.kind !== 'vpn' && rate.kind !== 'internal');
  const sum = (key: 'rxRate' | 'txRate') =>
    physical.some((rate) => rate[key] !== undefined)
      ? physical.reduce((total, rate) => total + (rate[key] ?? 0), 0)
      : undefined;
  return { rx: sum('rxRate'), tx: sum('txRate') };
};

export const formatRate = (bytesPerSecond?: number): string => {
  if (bytesPerSecond === undefined || !Number.isFinite(bytesPerSecond)) return '—';
  const bits = bytesPerSecond * 8;
  if (bits >= 1e6) return `${(bits / 1e6).toFixed(bits >= 1e7 ? 0 : 1)} Mbit/s`;
  if (bits >= 1e3) return `${(bits / 1e3).toFixed(bits >= 1e4 ? 0 : 1)} kbit/s`;
  return `${Math.round(bits)} bit/s`;
};

export const formatBytes = (bytes: number): string => {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
};
