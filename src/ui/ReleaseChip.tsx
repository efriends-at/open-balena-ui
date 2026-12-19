import * as React from 'react';
import { ReferenceField } from 'react-admin';
import SemVerChip from './SemVerChip';
import { relationshipId } from '../lib/deviceServicePresentation';

/** A release as a version chip, linked to the release: of a service install, a device target, … */
export const ReleaseChip: React.FC<{ release: unknown }> = ({ release }) => {
  const id = relationshipId(release);
  return id == null ? null : (
    <ReferenceField record={{ id, release: id }} source='release' reference='release' link='show'>
      <SemVerChip />
    </ReferenceField>
  );
};

export default ReleaseChip;
