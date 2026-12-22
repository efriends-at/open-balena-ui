// Links into lists with pre-filled filters (react-admin keeps list filters in the `filter` query
// parameter as JSON). The keys match the lists' own filter controls, so the filter shows up there
// and can be removed.

export const FLEET_FILTER = 'belongs to-application@eq';
export const OVERALL_STATUS_FILTER = 'overall status@in';

export const listPath = (resource: string, filter: Record<string, unknown>): string =>
  `/${encodeURIComponent(resource)}?filter=${encodeURIComponent(JSON.stringify(filter))}`;

export const deviceListPath = (filter: Record<string, unknown>): string => listPath('device', filter);

export const deviceListPathForFleet = (fleetId: number | string, status?: string): string =>
  deviceListPath({ [FLEET_FILTER]: Number(fleetId), ...(status ? { [OVERALL_STATUS_FILTER]: [status] } : {}) });

/** The page of a record, e.g. of a release. */
export const showPath = (resource: string, id: number | string): string =>
  `/${encodeURIComponent(resource)}/${encodeURIComponent(id)}/show`;
