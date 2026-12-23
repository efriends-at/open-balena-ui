import type { FleetImageStatus } from '../dataProvider/openBalenaDataProvider';
import { t } from '../i18n';

export type KeyExpiry = 'never' | '1d' | '7d' | '30d' | '1y';

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRY_DAYS: Record<Exclude<KeyExpiry, 'never'>, number> = { '1d': 1, '7d': 7, '30d': 30, '1y': 365 };

/** ISO expiry date of the provisioning key, or undefined for a key that never expires. */
export const provisioningKeyExpiry = (expiry: KeyExpiry, now: number = Date.now()): string | undefined =>
  expiry === 'never' ? undefined : new Date(now + EXPIRY_DAYS[expiry] * DAY_MS).toISOString();

const megabytes = (bytes: number): string => `${Math.round(bytes / (1024 * 1024))} MB`;

export const fleetImageProgressLabel = (status: Pick<FleetImageStatus, 'state' | 'progress'>): string => {
  if (status.state === 'ready') return t('Image ready, starting the download…');
  if (status.state === 'failed') return t('The image could not be prepared.');
  const progress = status.progress;
  if (!progress) return t('Preparing the image…');
  return progress.total
    ? t('Downloading the balenaOS base image: %{received} of %{total}', {
        received: megabytes(progress.received),
        total: megabytes(progress.total),
      })
    : t('Downloading the balenaOS base image: %{received}', { received: megabytes(progress.received) });
};
