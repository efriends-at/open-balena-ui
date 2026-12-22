import * as React from 'react';
import { FunctionField, type FunctionFieldProps } from 'react-admin';
import type { DeviceVersionKind } from '../lib/deviceVersionRelease';
import DeviceVersion from './DeviceVersion';

/** Device list column: the Host OS or Supervisor version (DeviceVersion). */
export const DeviceVersionField: React.FC<Omit<FunctionFieldProps<any>, 'render'> & { kind: DeviceVersionKind }> = ({
  kind,
  ...props
}) => <FunctionField {...props} render={(record) => <DeviceVersion device={record} kind={kind} compact />} />;

export default DeviceVersionField;
