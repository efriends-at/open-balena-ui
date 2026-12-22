import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import environment from '../lib/reactAppEnv';
import versions from '../versions';
import type { Choice } from './FieldEditor';
import { getSemver } from './SemVerChip';

// Choices of the field editors that are records of another resource.

export const applicationClass = versions.optionalField(
  'applicationIsOfClass',
  environment.REACT_APP_OPEN_BALENA_API_VERSION,
);

/** All records of a resource, by name. */
export const loadRecordChoices =
  (resource: string, nameField: string, filter: Record<string, unknown> = {}) =>
  async (dataProvider: OpenBalenaDataProvider): Promise<Choice[]> => {
    const { data } = await dataProvider.getList(resource, {
      pagination: { page: 1, perPage: 1000 },
      sort: { field: nameField, order: 'ASC' },
      filter,
    });
    return data.map((record) => ({ id: record.id, name: String(record[nameField] ?? record.id) }));
  };

export const loadFleetChoices = loadRecordChoices(
  'application',
  'app name',
  applicationClass ? { [applicationClass]: 'fleet' } : {},
);

export const fleetClasses: Choice[] = [
  { id: 'fleet', name: 'Fleet' },
  { id: 'app', name: 'App' },
  { id: 'block', name: 'Block' },
];

/** The releases of a fleet, newest first. */
export const loadReleases = async (dataProvider: OpenBalenaDataProvider, fleetId: unknown) => {
  const { data } = await dataProvider.getList('release', {
    pagination: { page: 1, perPage: 1000 },
    sort: { field: 'id', order: 'DESC' },
    filter: { 'belongs to-application': fleetId },
  });
  return data;
};

export const loadReleaseChoices = async (dataProvider: OpenBalenaDataProvider, fleetId: unknown): Promise<Choice[]> =>
  (await loadReleases(dataProvider, fleetId)).map((release) => ({ id: release.id, name: getSemver(release) }));
