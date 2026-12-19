import * as React from 'react';
import { FunctionField, useGetManyAggregate, type FunctionFieldProps } from 'react-admin';
import { Box, Tooltip } from '@mui/material';
import { NOT_REPORTED, notReportedHint, versionState } from '../lib/deviceVersionDisplay';
import DeviceUpdateStatusIcon from './DeviceUpdateStatusIcon';
import { getDeviceOsUpdateProgress } from '../lib/deviceUpdateProgress';
import { normalizeVersion, relationId } from '../lib/deviceBulkUpdate';
import { DEVICE_VERSION, type DeviceVersionKind } from '../lib/deviceVersionRelease';
import DeviceVersionChip from './DeviceVersionChip';
import ReleaseChip from './ReleaseChip';
import { isDeviceOnline } from '../lib/deviceStatus';

// Device list: reported OS / Supervisor version and, while a target is set and not reached yet,
// "current → target" with the updating / outdated icon (same icons as the release column). Both
// versions are chips linked to their releases, like the release column.

type Kind = DeviceVersionKind;

const row = { display: 'inline-flex', alignItems: 'center', gap: 0.5, whiteSpace: 'nowrap' } as const;

const VersionCell: React.FC<{ record: Record<string, any>; kind: Kind }> = ({ record, kind }) => {
  const { reported, target, label } = DEVICE_VERSION[kind];
  const targetId = relationId(record[target]);
  const { data } = useGetManyAggregate('release', { ids: targetId ? [targetId] : [] }, { enabled: Boolean(targetId) });
  const current = normalizeVersion(record[reported]);
  const targetVersion = normalizeVersion(data?.[0]?.['raw version']);
  const state = versionState(current, targetVersion);
  const progress = kind === 'os' ? getDeviceOsUpdateProgress(record) : undefined;
  const variant = kind === 'os' && record['os variant'] ? `-${record['os variant']}` : '';
  const updating = progress?.status === 'active';

  // unknown current version: no "outdated" warning, we cannot tell whether an update is needed
  if (state === 'unreported' && !updating) {
    return (
      <Box component='span' sx={row}>
        <Tooltip title={notReportedHint(label, targetVersion)}>
          <Box component='span' sx={{ color: 'text.secondary' }}>
            {NOT_REPORTED}
          </Box>
        </Tooltip>
        {targetVersion ? (
          <>
            {' → '}
            <ReleaseChip release={targetId} />
          </>
        ) : null}
      </Box>
    );
  }
  if (state === 'current') return <DeviceVersionChip device={record} kind={kind} suffix={variant} />;

  const status = updating ? 'updating' : 'outdated';
  const detail = updating
    ? `${label} update running: ${progress?.stage ?? ''}${progress?.progress !== undefined ? ` (${progress.progress}%)` : ''}`
    : progress?.status === 'failed'
      ? `${label} update failed: ${progress.stage}`
      : isDeviceOnline(record)
        ? `${label} ${targetVersion} pending`
        : `${label} ${targetVersion} pending (device offline)`;
  return (
    <Box component='span' sx={row}>
      <Tooltip title={detail}>
        <Box component='span' sx={{ display: 'inline-flex' }}>
          <DeviceUpdateStatusIcon status={status} fontSize='small' color={updating ? 'info' : 'warning'} />
        </Box>
      </Tooltip>
      {current ? <DeviceVersionChip device={record} kind={kind} /> : NOT_REPORTED}
      {' → '}
      <ReleaseChip release={targetId} />
      {updating && progress?.progress !== undefined ? ` (${progress.progress}%)` : ''}
    </Box>
  );
};

export const DeviceVersionField: React.FC<Omit<FunctionFieldProps<any>, 'render'> & { kind: Kind }> = ({
  kind,
  ...props
}) => <FunctionField {...props} render={(record) => <VersionCell record={record} kind={kind} />} />;

export default DeviceVersionField;
