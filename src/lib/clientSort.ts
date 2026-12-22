// Sorting in the browser, for list columns the backend cannot sort: the direct-database lists
// (users, organizations, API keys, ...) go through PostgREST, which cannot order by the number of
// related records or by a field of a referenced record. Their tables are small, so all matching
// rows are loaded, sorted here and paged.
//
// A column opts in with a sortBy of the form
//   count:<related resource>:<field of it pointing to this record>   number of related records
//   count:<related resource>:<field>:<other field>=<value>           only those with that value
//   ref:<field>:<referenced resource>:<shown field>                  a field of the referenced record

export type ClientSort =
  | { kind: 'count'; resource: string; target: string; filter?: Record<string, string> }
  | { kind: 'ref'; field: string; reference: string; label: string };

export const countSort = (resource: string, target: string, where?: { field: string; value: string }) =>
  ['count', resource, target, ...(where ? [`${where.field}=${where.value}`] : [])].join(':');
export const refSort = (field: string, reference: string, label: string) => `ref:${field}:${reference}:${label}`;

export const parseClientSort = (field: unknown): ClientSort | undefined => {
  if (typeof field !== 'string') return undefined;
  const parts = field.split(':');
  if (parts[0] === 'count' && parts.length === 3) return { kind: 'count', resource: parts[1], target: parts[2] };
  if (parts[0] === 'count' && parts.length === 4) {
    const [name, value] = parts[3].split('=');
    return { kind: 'count', resource: parts[1], target: parts[2], filter: { [name]: value } };
  }
  if (parts[0] === 'ref' && parts.length === 4)
    return { kind: 'ref', field: parts[1], reference: parts[2], label: parts[3] };
  return undefined;
};

export interface ListParams {
  pagination: { page: number; perPage: number };
  sort: { field: string; order: 'ASC' | 'DESC' };
  filter: Record<string, unknown>;
}

export interface ClientSortDataProvider {
  getList: (resource: string, params: ListParams) => Promise<{ data: any[]; total?: number }>;
  getMany: (resource: string, params: { ids: any[] }) => Promise<{ data: any[] }>;
}

const PAGE = 1000;
const ID_CHUNK = 200;

/** All rows matching `filter`, ordered by id. */
export const getAll = async (
  dp: Pick<ClientSortDataProvider, 'getList'>,
  resource: string,
  filter: Record<string, unknown>,
) => {
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const { data } = await dp.getList(resource, {
      pagination: { page, perPage: PAGE },
      sort: { field: 'id', order: 'ASC' },
      filter,
    });
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
};

const idOf = (value: unknown): unknown =>
  value && typeof value === 'object' && 'id' in (value as any) ? (value as any).id : value;

export const compareValues = (a: unknown, b: unknown): number => {
  if (a == null || a === '') return b == null || b === '' ? 0 : 1; // empty values last
  if (b == null || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
};

/** One page of `rows`, sorted by `keyOf`; ties keep their order, empty values stay last in both directions. */
export const sortedPage = <T>(
  rows: T[],
  keyOf: (row: T) => unknown,
  { sort, pagination: { page, perPage } }: Pick<ListParams, 'sort' | 'pagination'>,
): { data: T[]; total: number } => {
  const direction = String(sort.order).toUpperCase() === 'DESC' ? -1 : 1;
  const empty = (key: unknown) => key == null || key === '';
  const sorted = [...rows].sort((a, b) => {
    const [ka, kb] = [keyOf(a), keyOf(b)];
    return empty(ka) || empty(kb) ? compareValues(ka, kb) : compareValues(ka, kb) * direction;
  });
  return { data: sorted.slice((page - 1) * perPage, page * perPage), total: sorted.length };
};

/** One page of `resource`, sorted by `sort` in the browser. */
export const listClientSorted = async (
  dp: ClientSortDataProvider,
  resource: string,
  sort: ClientSort,
  params: ListParams,
): Promise<{ data: any[]; total: number }> => {
  const rows = await getAll(dp, resource, params.filter ?? {});
  const keys = new Map<unknown, unknown>();
  if (sort.kind === 'count') {
    for (const row of rows) keys.set(row.id, 0);
    const ids = rows.map((row) => row.id);
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      const filter = { ...sort.filter, [`${sort.target}@in`]: ids.slice(i, i + ID_CHUNK) };
      for (const related of await getAll(dp, sort.resource, filter)) {
        const owner = idOf(related[sort.target]);
        keys.set(owner, ((keys.get(owner) as number) ?? 0) + 1);
      }
    }
  } else {
    const refIds = [...new Set(rows.map((row) => idOf(row[sort.field])).filter((id) => id != null))];
    const labels = new Map<unknown, unknown>();
    for (let i = 0; i < refIds.length; i += ID_CHUNK) {
      const { data } = await dp.getMany(sort.reference, { ids: refIds.slice(i, i + ID_CHUNK) });
      for (const ref of data) labels.set(ref.id, ref[sort.label]);
    }
    for (const row of rows) keys.set(row.id, labels.get(idOf(row[sort.field])));
  }
  return sortedPage(rows, (row) => keys.get(row.id), params);
};
