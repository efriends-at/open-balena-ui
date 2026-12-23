import { t } from '../i18n';

// Delete the device's active WLAN (NetworkManager connection) through the host OS SSH.
// balenaOS keeps the connection profiles in NetworkManager's keyfiles; `nmcli connection delete`
// deactivates the connection and removes its file, so it stays gone after a reboot.

const MARK = '@@obui';

export const wifiListScript = (): string =>
  [
    'nmcli -t -e yes -f NAME,UUID,TYPE,DEVICE,FILENAME connection show --active',
    `echo "${MARK} devices"`,
    'nmcli -t -e yes -f DEVICE,TYPE,STATE device status',
  ].join('\n');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isConnectionUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

// Only an UUID that passed isConnectionUuid reaches the script.
export const wifiDeleteScript = (uuid: string): string => {
  if (!isConnectionUuid(uuid)) throw new Error(t('Invalid connection UUID'));
  return `nmcli connection delete uuid ${uuid}`;
};

// nmcli's terse output: fields split by ':', with ':' and '\' inside values escaped by '\'.
export const splitTerse = (line: string): string[] => {
  const fields: string[] = [''];
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '\\' && i + 1 < line.length) {
      fields[fields.length - 1] += line[i + 1];
      i += 1;
    } else if (char === ':') {
      fields.push('');
    } else {
      fields[fields.length - 1] += char;
    }
  }
  return fields;
};

export interface WifiConnection {
  name: string;
  uuid: string;
  device: string;
  filename: string;
}

export interface NetworkUplink {
  device: string;
  type: string;
}

export interface WifiState {
  active: WifiConnection[];
  // connected interfaces that are not WLAN and not internal (ethernet, cellular): the device stays
  // reachable through them once the WLAN is gone
  otherUplinks: NetworkUplink[];
}

const UPLINK_TYPES = new Set(['ethernet', 'gsm', 'cdma', 'modem']);

export const parseWifiState = (output: string): WifiState => {
  const state: WifiState = { active: [], otherUplinks: [] };
  let section: 'connections' | 'devices' = 'connections';
  for (const raw of output.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    if (line === `${MARK} devices`) {
      section = 'devices';
      continue;
    }
    const fields = splitTerse(line);
    if (section === 'connections') {
      const [name, uuid, type, device, filename] = fields;
      if (type === '802-11-wireless' && isConnectionUuid(uuid)) {
        state.active.push({ name, uuid, device: device ?? '', filename: filename ?? '' });
      }
    } else {
      const [device, type, deviceState] = fields;
      if (UPLINK_TYPES.has(type) && deviceState?.startsWith('connected')) state.otherUplinks.push({ device, type });
    }
  }
  return state;
};
