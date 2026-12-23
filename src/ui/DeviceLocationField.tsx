import { Link } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { useDataProvider } from 'react-admin';
import { loadDeviceLocation, openStreetMapUrl, saveDeviceLocation, validateLocation } from '../lib/deviceLocation';
import { refId } from '../lib/varOverrides';
import type { ResourceRecord } from '../types/resource';
import { DetailField } from './DetailFields';
import { FieldEditor } from './FieldEditor';
import { t } from '../i18n';

/** The device's location (its tag, else the fleet's), with a link to the map; editing sets the device's tag. */
export const DeviceLocationField: React.FC<{ device: ResourceRecord }> = ({ device }) => {
  const dataProvider = useDataProvider();
  const deviceId = Number(device.id);
  const fleetId = refId(device['belongs to-application']);
  const { data, error } = useQuery({
    queryKey: ['device location', deviceId, fleetId],
    queryFn: () => loadDeviceLocation(dataProvider, deviceId, fleetId),
  });
  return (
    <DetailField
      label={
        <>
          {t('Location')}{' '}
          {data !== undefined && (
            <FieldEditor
              source='location'
              title={t('Location')}
              currentValue={data?.source === 'device' ? data.value : ''}
              notice={t(
                'Latitude and longitude in degrees, e.g. 48.2082, 16.3738. Empty: the location of the fleet, if it has one.',
              )}
              validate={validateLocation}
              saveValue={(value) => saveDeviceLocation(dataProvider, deviceId, value == null ? null : String(value))}
              iconOnly
            />
          )}
        </>
      }
    >
      {data?.location ? (
        <>
          <Link href={openStreetMapUrl(data.location)} target='_blank' rel='noreferrer'>
            {data.value}
          </Link>
          {data.source === 'fleet' && t(' (fleet)')}
        </>
      ) : error ? (
        t('Unavailable')
      ) : data === undefined ? null : (
        data?.value || t('Not set')
      )}
    </DetailField>
  );
};
