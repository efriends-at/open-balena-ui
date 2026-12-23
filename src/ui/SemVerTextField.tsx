import Tooltip from '@mui/material/Tooltip';
import Typography, { TypographyProps } from '@mui/material/Typography';
import React from 'react';
import { RaRecord, useRecordContext } from 'react-admin';
import { getStringLength } from '../lib/common';
import { getSemver } from './SemVerChip';
import { t } from '../i18n';

interface SemVerTextFieldProps extends TypographyProps {
  record?: RaRecord | Record<string, any> | null;
  emptyText?: string;
  emptyCommitText?: string;
  label?: string;
  sortable?: boolean;
  sortBy?: string;
  /** field the generic filter uses for this column (read by the list's column model) */
  filterSource?: string;
}

const SemVerTextField: React.FC<SemVerTextFieldProps> = ({
  record: recordProp,
  emptyText = t('Unknown'),
  emptyCommitText = t('unknown commit'),
  label,
  sortable,
  sortBy,
  filterSource: _filterSource,
  ...rest
}) => {
  const contextRecord = useRecordContext<RaRecord | Record<string, any>>();
  const record = recordProp ?? contextRecord;

  if (!record) {
    return getStringLength(emptyText) > 0 ? (
      <Typography component='span' variant='body2' {...rest}>
        {emptyText}
      </Typography>
    ) : null;
  }

  const semver = getSemver(record);
  const commit = record['commit'] ?? emptyCommitText;

  return (
    <Tooltip placement='top' arrow={true} title={commit}>
      <Typography component='span' variant='body2' {...rest}>
        {semver}
      </Typography>
    </Tooltip>
  );
};

export default SemVerTextField;
