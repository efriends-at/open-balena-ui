import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRecordContext } from 'react-admin';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import { deviceRefreshFailure, type ResolvedDeviceActionTarget } from '../lib/deviceRefresh';
import environment from '../lib/reactAppEnv';
import type { ResourceRecord } from '../types/resource';
import versions from '../versions';
import { FieldEditor, type Choice, type FieldEditorProps } from './FieldEditor';
import { refreshDeviceStateQueries, useDeviceRefreshActions } from './useDeviceRefreshActions';
import { t } from '../i18n';

/** Fields whose change the device then carries out: the page polls faster until it is done. */
const targetKinds = {
  'should be operated by-release': 'host-os',
  'should be managed by-release': 'supervisor',
  [versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION)]: 'release',
} as Record<string, 'host-os' | 'supervisor' | 'release' | undefined>;

/** The field editor of the device page. */
export const DeviceFieldEditor: React.FC<Omit<FieldEditorProps, 'trackSave'>> = (props) => {
  const record = useRecordContext<ResourceRecord>();
  const queryClient = useQueryClient();
  const refreshActions = useDeviceRefreshActions();
  const kind = targetKinds[props.source];
  const trackSave: FieldEditorProps['trackSave'] = (value, choice) => {
    if (!record || !kind) return undefined;
    const id = refreshActions.begin({
      deviceId: record.id,
      kind,
      targetField: props.source,
      targetReleaseId: value,
      targetVersion: choice?.targetVersion,
      baselineFailure: deviceRefreshFailure(record),
    });
    return {
      acknowledge: (target) => refreshActions.acknowledge(id, target),
      cancel: () => refreshActions.cancel(id),
      refresh: () => refreshDeviceStateQueries(queryClient, record.id),
    };
  };
  return <FieldEditor {...props} trackSave={trackSave} />;
};

const loadUpdateChoices =
  (kind: 'operatingSystems' | 'supervisors') =>
  async (dataProvider: OpenBalenaDataProvider, record: ResourceRecord): Promise<Choice[]> => {
    const deviceTypeId = Number(record['is of-device type']);
    const currentOsVersion = String(record['os version'] ?? '');
    const currentSupervisorVersion = String(record['supervisor version'] ?? '');
    const options = await dataProvider.getDeviceUpdateOptions({
      deviceTypeId,
      currentOsVersion,
      currentSupervisorVersion,
    });
    return options[kind].map((option, index) => ({
      id: option.id,
      name: `${option.version}${index === 0 ? t(' (recommended)') : ''}`,
      knownIssues: option.knownIssues,
      targetVersion: option.version,
    }));
  };

export const loadOperatingSystemChoices = loadUpdateChoices('operatingSystems');
export const loadSupervisorChoices = loadUpdateChoices('supervisors');

// supervisor versions below the running one, newest first (for a downgrade)
export const loadOlderSupervisorChoices = async (
  dataProvider: OpenBalenaDataProvider,
  record: ResourceRecord,
): Promise<Choice[]> => {
  const options = await dataProvider.getDeviceUpdateOptions({
    deviceTypeId: Number(record['is of-device type']),
    currentOsVersion: String(record['os version'] ?? ''),
    currentSupervisorVersion: String(record['supervisor version'] ?? ''),
    includeOlderSupervisors: true,
  });
  return (options.olderSupervisors ?? []).map((option) => ({
    id: option.id,
    name: option.version,
    targetVersion: option.version,
  }));
};

export const saveSupervisorTarget = async (
  dataProvider: OpenBalenaDataProvider,
  record: ResourceRecord,
  choice: Choice,
): Promise<ResolvedDeviceActionTarget> => {
  if (typeof choice.targetVersion !== 'string' || !choice.targetVersion.trim())
    throw new Error(t('The selected Supervisor release has no version.'));
  const deviceId = Number(record.id);
  if (!Number.isSafeInteger(deviceId) || deviceId <= 0) throw new Error(t('The device ID is invalid.'));
  const result = await dataProvider.setDeviceSupervisorTarget({
    deviceId,
    version: choice.targetVersion,
  });
  if (
    !result ||
    typeof result !== 'object' ||
    !Number.isSafeInteger(result.releaseId) ||
    result.releaseId <= 0 ||
    typeof result.version !== 'string' ||
    result.version !== choice.targetVersion
  )
    throw new Error(t('The Supervisor target response is invalid.'));
  return { targetReleaseId: result.releaseId, targetVersion: result.version };
};
