import * as React from 'react';
import { ReferenceField } from 'react-admin';
import { Chip } from '@mui/material';
import type { TargetReleaseOrigin } from '../lib/targetRelease';
import SemVerChip from './SemVerChip';
import TargetReleaseIcon from './TargetReleaseIcon';
import TargetReleaseTooltip from './TargetReleaseTooltip';
import { t } from '../i18n';

/** The release a device or fleet should run, linked to it; the icon tells where the target comes from. */
export const TargetReleaseChip: React.FC<{ release?: string | number; origin: TargetReleaseOrigin }> = ({
  release,
  origin,
}) => {
  const icon = <TargetReleaseIcon origin={origin} fontSize='small' />;
  return release === undefined ? (
    <TargetReleaseTooltip origin={origin}>
      <Chip icon={icon} label={t('Latest')} size='small' variant='outlined' />
    </TargetReleaseTooltip>
  ) : (
    <ReferenceField record={{ id: release, release }} source='release' reference='release' link='show'>
      <TargetReleaseTooltip origin={origin}>
        <SemVerChip icon={icon} withTooltip={false} />
      </TargetReleaseTooltip>
    </ReferenceField>
  );
};

export default TargetReleaseChip;
