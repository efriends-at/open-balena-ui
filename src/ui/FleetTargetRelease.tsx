import * as React from 'react';
import { useRecordContext } from 'react-admin';
import { fleetPinField, resolveFleetTargetRelease } from '../lib/targetRelease';
import TargetReleaseChip from './TargetReleaseChip';

/** The release the surrounding fleet should run. */
export const FleetTargetRelease: React.FC = () => {
  const record = useRecordContext();
  if (!record) return null;
  const { targetReleaseId, origin } = resolveFleetTargetRelease({ record, pinField: fleetPinField });
  return <TargetReleaseChip release={targetReleaseId} origin={origin} />;
};
