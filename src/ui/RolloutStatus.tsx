import { Box, Chip, Typography } from '@mui/material';
import * as React from 'react';
import type { RolloutCounts, RolloutDeviceFilter, RolloutKind, RolloutStatus, RolloutSummary } from '../types/rollout';
import { t } from '../i18n';

/** Status and progress of a rollout, for the fleet's tab and the status page. */

export const rolloutKindLabels: Record<RolloutKind, string> = {
  app: t('App'),
  os: t('Host OS'),
  supervisor: t('Supervisor'),
};

/** What is rolled out: "1.4.0" of the app, "Host OS 9.4.3". */
export const rolloutTitle = ({ kind = 'app', version }: Pick<RolloutSummary, 'kind' | 'version'>): string =>
  kind === 'app' ? version : `${rolloutKindLabels[kind]} ${version}`;

const statusLabels: Record<RolloutStatus, string> = {
  running: t('Rollout running'),
  paused: t('Rollout paused'),
  approval: t('Waiting for approval'),
  review: t('Done, with failed devices'),
  finishing: t('Finishing'),
  finished: t('Finished'),
  cancelled: t('Cancelled'),
};

const statusColors: Record<RolloutStatus, React.ComponentProps<typeof Chip>['color']> = {
  running: 'primary',
  paused: 'warning',
  approval: 'warning',
  review: 'warning',
  finishing: 'primary',
  finished: 'success',
  cancelled: 'default',
};

export const RolloutStatusChip: React.FC<{ status: RolloutStatus }> = ({ status }) => (
  <Chip size='small' label={statusLabels[status]} color={statusColors[status]} />
);

export const rolloutGroups: Array<{ filter: RolloutDeviceFilter; label: string; color: string }> = [
  { filter: 'done', label: t('Done'), color: 'success.main' },
  { filter: 'updating', label: t('In progress'), color: 'info.main' },
  { filter: 'failed', label: t('With errors'), color: 'error.main' },
  { filter: 'waiting', label: t('Waiting'), color: 'text.disabled' },
  { filter: 'offline', label: t('Offline'), color: 'warning.main' },
  { filter: 'skipped', label: t('Skipped'), color: 'action.disabled' },
];

/** The groups that have devices, with their number. */
export const rolloutParts = (counts: RolloutCounts) =>
  rolloutGroups
    .map((group) => ({
      ...group,
      // the offline ones are waiting too
      count: group.filter === 'waiting' ? counts.waiting - counts.offline : counts[group.filter],
    }))
    .filter(({ count }) => count > 0);

export const RolloutBar: React.FC<{ counts: RolloutCounts; height: number }> = ({ counts, height }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
    <Box sx={{ flex: 1, display: 'flex', gap: '2px', height, borderRadius: '4px', overflow: 'hidden' }}>
      {rolloutParts(counts).map(({ filter, count, color }) => (
        <Box key={filter} sx={{ flex: `${count} 1 0`, minWidth: 4, bgcolor: color }} />
      ))}
    </Box>
    <Typography sx={{ fontWeight: 500 }}>
      {counts.done} / {counts.total}
    </Typography>
  </Box>
);
