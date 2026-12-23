import * as React from 'react';
import { Loading, useDataProvider } from 'react-admin';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button } from '@mui/material';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { DEVICE_VERSION, isDeviceVersionKind } from '../lib/deviceVersionRelease';
import { t } from '../i18n';

// /release-by-version/:kind/:deviceTypeId/:version (a device's Host OS or Supervisor version): looks the
// release up and goes on to it, like /devices/:uuid for a device.
export const ReleaseByVersion: React.FC = () => {
  const { kind, deviceTypeId, version } = useParams<{ kind?: string; deviceTypeId?: string; version?: string }>();
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const navigate = useNavigate();
  const typeId = Number(deviceTypeId);
  const valid = isDeviceVersionKind(kind) && Number.isInteger(typeId) && typeId > 0 && !!version;
  const { data, error, isPending } = useQuery({
    queryKey: ['deviceVersionRelease', kind, typeId, version],
    queryFn: ({ signal }) =>
      dataProvider.getDeviceVersionRelease({
        kind: kind as 'os' | 'supervisor',
        deviceTypeId: typeId,
        version: version!,
        signal,
      }),
    enabled: valid,
    retry: false,
    staleTime: Infinity,
  });
  if (!valid) return <Navigate to='/release' replace />;
  if (isPending) return <Loading />;
  if (data) return <Navigate to={`/release/${data.releaseId}/show`} replace />;
  return (
    <Box sx={{ p: 2 }}>
      <Alert
        severity='info'
        action={
          <Button color='inherit' size='small' onClick={() => navigate(-1)}>
            {t('Back')}
          </Button>
        }
      >
        {error instanceof Error
          ? error.message
          : t('No %{value} %{version} release found in openBalena.', { value: DEVICE_VERSION[kind].label, version })}
      </Alert>
    </Box>
  );
};

export default ReleaseByVersion;
