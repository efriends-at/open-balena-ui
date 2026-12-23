import * as React from 'react';
import { Chip, Tooltip } from '@mui/material';
import { Link } from 'react-router-dom';
import { DEVICE_VERSION, deviceVersionPath, type DeviceVersionKind } from '../lib/deviceVersionRelease';
import { normalizeVersion } from '../lib/deviceBulkUpdate';
import { t } from '../i18n';

/**
 * A device's reported Host OS or Supervisor version, as a chip like a release's. It links to the
 * route that looks the release up when it is opened; nothing is asked before the click.
 */
export const DeviceVersionChip: React.FC<{
  device: Record<string, unknown>;
  kind: DeviceVersionKind;
  /** the version to show, if not the reported one (e.g. a supervisor target already running) */
  version?: unknown;
  /** appended to the label, e.g. the OS variant */
  suffix?: string;
}> = ({ device, kind, version = device[DEVICE_VERSION[kind].reported], suffix = '' }) => {
  const label = normalizeVersion(version);
  if (!label) return null;
  const path = deviceVersionPath(device, kind, version);
  const chip = (
    <Chip
      size='small'
      label={`${label}${suffix}`}
      clickable={!!path}
      {...(path ? { component: Link, to: path } : {})}
      onClick={(event: React.MouseEvent) => event.stopPropagation()}
    />
  );
  return path ? (
    <Tooltip
      title={t('%{value} %{label}: open the release', { value: DEVICE_VERSION[kind].label, label })}
      placement='top'
      arrow
    >
      {chip}
    </Tooltip>
  ) : (
    chip
  );
};

export default DeviceVersionChip;
