import * as React from 'react';
import CopyChip from './CopyChip';

const MAX_LENGTH = 40;

/** The value of a variable or tag in a list: click to copy, a long one is cut. Nothing without a value. */
export const ValueChip: React.FC<{ value?: string | null }> = ({ value }) =>
  value == null ? null : (
    <CopyChip title={value} label={value.slice(0, MAX_LENGTH) + (value.length > MAX_LENGTH ? '...' : '')} />
  );

export default ValueChip;
