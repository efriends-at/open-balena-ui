import * as React from 'react';
import { Loading, Show, useGetList, useGetOne, useRecordContext } from 'react-admin';
import { Navigate, useParams } from 'react-router-dom';
import DashboardLayout, { deviceName } from './dashboardLayout';
import { DeviceRefreshProvider } from '../../ui/DeviceRefreshContext';

// Canonical device URL, the balena convention (`balena devices`): /devices/<uuid>/summary[/<tab>].
export const deviceUrl = (uuid: string, tab?: string): string =>
  `/devices/${encodeURIComponent(uuid)}/summary${tab ? `/${tab}` : ''}`;

// top bar title on every tab
const DeviceTitle: React.FC = () => <>{['Device', deviceName(useRecordContext())].filter(Boolean).join(' ')}</>;

const DeviceView: React.FC<{ id: string | number }> = ({ id }) => (
  <DeviceRefreshProvider key={id} deviceId={String(id)}>
    <Show
      resource='device'
      id={id}
      component='div'
      title={<DeviceTitle />}
      actions={false}
      queryOptions={{ refetchInterval: false, refetchOnMount: false }}
    >
      <DashboardLayout />
    </Show>
  </DeviceRefreshProvider>
);

// /devices/:uuid/summary/*: resolves the uuid to the device and shows its dashboard; the URL keeps the uuid.
export const DeviceByUuid: React.FC = () => {
  const { uuid } = useParams<{ uuid?: string }>();
  const { data, isPending, error } = useGetList(
    'device',
    { filter: { uuid }, pagination: { page: 1, perPage: 1 }, sort: { field: 'id', order: 'ASC' } },
    { enabled: !!uuid },
  );
  if (!uuid) return null;
  if (isPending) return <Loading />;
  const device = data?.[0];
  if (error || !device) return <Navigate to='/device' replace />;
  return <DeviceView id={device.id} />;
};

// /device/:id/show/* (react-admin's show route, used by every list and reference link): redirects to the uuid URL.
const DeviceDashboard: React.FC = () => {
  const { id, '*': tab } = useParams<{ 'id'?: string; '*'?: string }>();
  const { data, isPending, error } = useGetOne('device', { id }, { enabled: id != null });
  if (id == null) return null;
  if (isPending) return <Loading />;
  if (error || !data?.uuid) return <Navigate to='/device' replace />;
  return <Navigate to={deviceUrl(data.uuid, tab)} replace />;
};

export default DeviceDashboard;
