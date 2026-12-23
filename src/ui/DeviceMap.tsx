import { Box, useTheme } from '@mui/material';
// leaflet first: the cluster plugin extends it
import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import * as React from 'react';
import type { EstimatedArea, LocatedDevice, MapDevice } from '../lib/deviceLocation';
import { t } from '../i18n';
import { deviceOverallStatuses, deviceStateColor, worstDeviceStatus } from '../lib/deviceStatus';

// Devices as points in their status color on OpenStreetMap; close ones are one ring with their number, its colors are
// the shares of the statuses. Devices whose place is only estimated are in a dashed circle as large as the uncertainty.
// Loaded only where a map is shown (see FleetMap).

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
/** the license of the database asks for it, see server/ipLocation */
const IP_ATTRIBUTION = '<a href="https://db-ip.com" target="_blank" rel="noreferrer">IP Geolocation by DB-IP</a>';
const MAX_ZOOM = 19;
/** a single device is shown with its surroundings */
const MAX_FIT_ZOOM = 14;
/** shown while no device has a location: Austria and southern Germany */
const START: L.LatLngBoundsLiteral = [
  [46.4, 7.5],
  [50.6, 17.2],
];
const POINT = 16;
const CLUSTER = 36;
const COUNT = 24;

type DeviceMarker = L.Marker & { deviceStatus: string };

const statusLabel = (status: string): string =>
  deviceOverallStatuses.find(({ value }) => value === status)?.label ?? t('Unknown');

const icon = (size: number, className: string, style: Partial<CSSStyleDeclaration>, text = '') => {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  Object.assign(element.style, style);
  return L.divIcon({ html: element, className: '', iconSize: [size, size] });
};

const clusterIcon = (cluster: L.MarkerCluster) => {
  const statuses = (cluster.getAllChildMarkers() as DeviceMarker[]).map(({ deviceStatus }) => deviceStatus).sort();
  const stops = statuses.map((status, index) => {
    const [from, to] = [index, index + 1].map((part) => `${(part / statuses.length) * 100}%`);
    return `${deviceStateColor(status)} ${from} ${to}`;
  });
  const ring = icon(CLUSTER, 'device-cluster', { background: `conic-gradient(${stops.join(', ')})` });
  const count = document.createElement('span');
  count.textContent = String(statuses.length);
  (ring.options.html as HTMLElement).append(count);
  return ring;
};

const deviceLabel = ({ name, status }: MapDevice) => `${name}: ${statusLabel(status)}`;

/** Lines of text as an element, not a string: leaflet would read a device's name as HTML. */
const lines = (texts: string[]) => {
  const element = document.createElement('div');
  element.append(
    ...texts.map((text) => {
      const line = document.createElement('div');
      line.textContent = text;
      return line;
    }),
  );
  return element;
};

/** A menu of an area's devices. */
const deviceMenu = (devices: MapDevice[], open: (id: number) => void) => {
  const menu = document.createElement('div');
  menu.className = 'device-menu';
  menu.append(
    ...devices.map((device) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = deviceLabel(device);
      button.addEventListener('click', () => open(device.id));
      return button;
    }),
  );
  return menu;
};

const estimatedArea = (area: EstimatedArea, open: (id: number) => void): L.Layer => {
  const { latitude, longitude, radiusKm, place, devices } = area;
  const circle = L.circle([latitude, longitude], {
    radius: radiusKm * 1000,
    color: deviceStateColor(worstDeviceStatus(devices.map(({ status }) => status)) ?? ''),
    weight: 2,
    dashArray: '5 5',
    fillOpacity: 0.18,
  });
  const about = t('Estimated from the IP address: around %{place}, about ± %{radius} km', { place, radius: radiusKm });
  const names = devices.length > 10 ? [t('%{count} devices', { count: devices.length })] : devices.map(deviceLabel);
  circle.bindTooltip(lines([about, ...names]), { sticky: true });
  if (devices.length === 1) return circle.on('click', () => open(devices[0].id));
  circle.bindPopup(deviceMenu(devices, open), { maxHeight: 220 });
  circle.on('popupopen', () => circle.closeTooltip());
  // the number, without the look of a place
  const count = L.marker([latitude, longitude], {
    icon: icon(COUNT, 'device-count', {}, String(devices.length)),
    interactive: false,
    keyboard: false,
  });
  return L.layerGroup([circle, count]);
};

const deviceMarker = (device: LocatedDevice, open: (id: number) => void) => {
  const { id, status, latitude, longitude } = device;
  const label = deviceLabel(device);
  const marker = L.marker([latitude, longitude], {
    icon: icon(POINT, 'device-point', { backgroundColor: deviceStateColor(status) }),
    alt: label,
  }) as DeviceMarker;
  marker.deviceStatus = status;
  return marker.bindTooltip(lines([label]), { direction: 'top', offset: [0, -POINT / 2] }).on('click', () => open(id));
};

const DeviceMap: React.FC<{
  devices: LocatedDevice[];
  estimated: EstimatedArea[];
  onOpen: (deviceId: number) => void;
  /** the map fills its panel */
  minHeight: number;
}> = ({ devices, estimated, onOpen, minHeight }) => {
  const dark = useTheme().palette.mode === 'dark';
  const container = React.useRef<HTMLDivElement>(null);
  const [view, setView] = React.useState<{ map: L.Map; markers: L.MarkerClusterGroup; areas: L.LayerGroup }>();
  const open = React.useRef(onOpen);
  React.useEffect(() => {
    open.current = onOpen;
  }, [onOpen]);

  React.useEffect(() => {
    // the wheel scrolls the page until the map is clicked
    const map = L.map(container.current!, { scrollWheelZoom: false, maxZoom: MAX_ZOOM });
    map.attributionControl.setPrefix(false);
    map.on('click', () => map.scrollWheelZoom.enable());
    map.on('mouseout', () => map.scrollWheelZoom.disable());
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: MAX_ZOOM }).addTo(map);
    const markers = L.markerClusterGroup({
      iconCreateFunction: clusterIcon,
      showCoverageOnHover: false,
      maxClusterRadius: 40,
    }).addTo(map);
    const resized = new ResizeObserver(() => map.invalidateSize());
    resized.observe(container.current!);
    setView({ map, markers, areas: L.layerGroup().addTo(map) });
    return () => {
      resized.disconnect();
      map.remove();
    };
  }, []);

  // only when the places change, not when a status does: the user may have moved the map
  const places = JSON.stringify([
    ...devices.map(({ latitude, longitude }) => [latitude, longitude, 0]),
    ...estimated.map(({ latitude, longitude, radiusKm }) => [latitude, longitude, radiusKm]),
  ]);
  React.useEffect(() => {
    const shown: Array<[number, number, number]> = JSON.parse(places);
    const bounds = L.latLngBounds([]);
    for (const [latitude, longitude, radiusKm] of shown)
      bounds.extend(L.latLng(latitude, longitude).toBounds(radiusKm * 2000));
    view?.map.fitBounds(shown.length ? bounds : START, {
      padding: shown.length ? [40, 40] : [0, 0],
      maxZoom: MAX_FIT_ZOOM,
      animate: false,
    });
  }, [view, places]);

  React.useEffect(() => {
    if (!view) return;
    view.markers.clearLayers();
    view.markers.addLayers(devices.map((device) => deviceMarker(device, (id) => open.current(id))));
  }, [view, devices]);

  React.useEffect(() => {
    if (!view) return;
    view.areas.clearLayers();
    // the smaller ones on top, else they could not be clicked
    for (const area of [...estimated].sort((a, b) => b.radiusKm - a.radiusKm))
      view.areas.addLayer(estimatedArea(area, (id) => open.current(id)));
  }, [view, estimated]);

  const hasEstimates = estimated.length > 0;
  React.useEffect(() => {
    if (!view || !hasEstimates) return;
    view.map.attributionControl.addAttribution(IP_ATTRIBUTION);
    return () => void view.map.attributionControl.removeAttribution(IP_ATTRIBUTION);
  }, [view, hasEstimates]);

  return (
    <Box
      sx={{
        'flexGrow': 1,
        minHeight,
        'position': 'relative',
        // leaflet's layers stay below the app bar and menus
        'isolation': 'isolate',
        '& .leaflet-container': {
          position: 'absolute',
          inset: 0,
          fontFamily: 'inherit',
          ...(dark && { background: '#1b1b1b' }),
        },
        '& .device-point, & .device-cluster': { boxSizing: 'border-box', borderRadius: '50%', cursor: 'pointer' },
        '& .device-point': { width: POINT, height: POINT, border: '2px solid #fff', boxShadow: '0 1px 4px #0008' },
        // a click would leave a square outline around the circle
        '& path.leaflet-interactive:focus': { outline: 'none' },
        '& .device-count': {
          width: COUNT,
          height: COUNT,
          lineHeight: `${COUNT}px`,
          textAlign: 'center',
          fontSize: 14,
          fontWeight: 700,
          color: dark ? '#fff' : '#000',
          textShadow: dark ? '0 0 4px #000' : '0 0 4px #fff',
        },
        '& .device-menu button': {
          'all': 'unset',
          'display': 'block',
          'padding': '4px 0',
          'cursor': 'pointer',
          'fontSize': 13,
          '&:hover, &:focus-visible': { textDecoration: 'underline' },
        },
        '& .device-cluster': {
          'width': CLUSTER,
          'height': CLUSTER,
          'padding': '5px',
          'boxShadow': '0 1px 4px #0008',
          '& span': {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            borderRadius: '50%',
            bgcolor: 'background.paper',
            color: 'text.primary',
            fontSize: 13,
            fontWeight: 600,
          },
        },
        ...(dark && {
          '& .leaflet-overlay-pane': { filter: 'brightness(1.7)' },
          '& .leaflet-tile-pane': { filter: 'invert(1) hue-rotate(180deg) saturate(0.4) brightness(0.9)' },
        }),
      }}
    >
      {/* leaflet adds its classes here: a className from React would remove them */}
      <div ref={container} />
    </Box>
  );
};

export default DeviceMap;
