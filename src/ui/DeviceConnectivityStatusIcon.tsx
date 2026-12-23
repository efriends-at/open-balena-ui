import CancelIcon from '@mui/icons-material/Cancel';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { Tooltip } from '@mui/material';
import { formatDateTime } from '../i18n/dateTime';
import React from 'react';
import { t } from '../i18n';

type DeviceConnectivityRecord = Record<string, unknown>;

export const VpnStatusIcon: React.FC<{ record: DeviceConnectivityRecord; size?: 'small' | 'medium' }> = ({
  record,
  size = 'medium',
}) => {
  const connected = record['is connected to vpn'] === true;
  const changedAt = new Date(String(record['last vpn event'] ?? ''));
  const title = Number.isNaN(changedAt.getTime())
    ? connected
      ? t('VPN connected')
      : t('VPN disconnected')
    : t('VPN state changed %{date}', { date: formatDateTime(changedAt) });

  return (
    <Tooltip title={title} placement='top' arrow>
      <span style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle', lineHeight: 0 }}>
        {connected ? (
          <CheckCircleIcon color='success' aria-label={t('Connected')} fontSize={size} />
        ) : (
          <CancelIcon color='error' aria-label={t('Disconnected')} fontSize={size} />
        )}
      </span>
    </Tooltip>
  );
};

export const HeartbeatStatusIcon: React.FC<{ record: DeviceConnectivityRecord; size?: 'small' | 'medium' }> = ({
  record,
  size = 'medium',
}) => {
  const online = record['api heartbeat state'] === 'online';
  const changedAt = new Date(String(record['changed api heartbeat state on-date'] ?? ''));
  const title = Number.isNaN(changedAt.getTime())
    ? online
      ? t('Heartbeat online')
      : t('Heartbeat offline')
    : t('Heartbeat state changed %{date}', { date: formatDateTime(changedAt) });

  return (
    <Tooltip title={title} placement='top' arrow>
      <span style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle', lineHeight: 0 }}>
        {online ? (
          <CheckCircleIcon color='success' aria-label={t('Online')} fontSize={size} />
        ) : (
          <CancelIcon color='error' aria-label={t('Offline')} fontSize={size} />
        )}
      </span>
    </Tooltip>
  );
};
