import Chip, { ChipProps } from '@mui/material/Chip';
import Tooltip from '@mui/material/Tooltip';
import React from 'react';
import { RaRecord, useRecordContext } from 'react-admin';
import { releaseVersionLabel } from '../lib/releaseVersion';
import { t } from '../i18n';

/** Version label of a release, e.g. "1.0.0+rev2" (see releaseVersionLabel). */
export function getSemver(record: RaRecord | Record<string, any>): string {
  return releaseVersionLabel(record);
}

interface SemVerChipProps extends Omit<ChipProps, 'label'> {
  record?: RaRecord | Record<string, any> | null;
  showBlankOnNull?: boolean;
  withTooltip?: boolean;
}

const SemVerChip: React.FC<SemVerChipProps> = ({
  record: recordProp,
  showBlankOnNull = false,
  withTooltip = true,
  ...rest
}) => {
  const contextRecord = useRecordContext<RaRecord | Record<string, any>>();
  const record = recordProp ?? contextRecord;

  if (!record) {
    return showBlankOnNull ? null : <Chip label={t('Unknown')} color='error' {...rest} />;
  }

  const semver = getSemver(record);
  const commit = record['commit'] ?? t('unknown commit');
  const chip = <Chip label={semver} size='small' {...rest} />;

  if (!withTooltip) {
    return chip;
  }

  return (
    // the whole version too: where a chip is narrow, its label ends in "…"
    <Tooltip title={`${semver} · ${commit}`} placement='top' arrow={true}>
      {chip}
    </Tooltip>
  );
};

export default SemVerChip;
