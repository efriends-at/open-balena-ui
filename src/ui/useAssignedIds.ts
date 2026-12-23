import * as React from 'react';
import { useGetList, useRecordContext, type Identifier } from 'react-admin';
import { useFormContext, useWatch } from 'react-hook-form';

const unchanged = (ids: Identifier[]) => ids;

/**
 * The records assigned to the edited one (a user's roles, a role's permissions …) as the form value
 * `source`. The form holds the only copy, so what is shown is what gets saved. It starts with the
 * assignments as they are now: a list remembered from an earlier visit would bring back what was
 * changed since. `ids` is undefined until they are loaded; the form value is too, and is not saved.
 */
export const useAssignedIds = ({
  source,
  reference,
  target,
  field,
  toFormValue = unchanged,
  ready = true,
}: {
  source: string;
  /** the resource of the assignments, e.g. "user-has-role" */
  reference: string;
  /** its field with the edited record */
  target: string;
  /** its field with the assigned record */
  field: string;
  /** what the form starts with */
  toFormValue?: (ids: Identifier[]) => Identifier[];
  /** false: toFormValue does not have its data yet */
  ready?: boolean;
}): { ids?: Identifier[]; setIds: (ids: Identifier[]) => void } => {
  const record = useRecordContext();
  const { setValue } = useFormContext();
  const ids: Identifier[] | undefined = useWatch({ name: source });

  const { data, isFetchedAfterMount, error } = useGetList(
    reference,
    {
      pagination: { page: 1, perPage: 1000 },
      sort: { field: 'id', order: 'ASC' },
      filter: record?.id ? { [target]: record.id } : {},
    },
    { enabled: Boolean(record?.id), refetchOnMount: 'always' },
  );
  const assignments = isFetchedAfterMount && !error ? data : undefined;

  // also after the form was reset to a newly loaded record, which does not include the assignments
  React.useEffect(() => {
    if (ids !== undefined || !ready || !assignments) return;
    const assigned = assignments.map((assignment) => assignment[field]).filter((id): id is Identifier => id != null);
    setValue(source, toFormValue(assigned), { shouldDirty: false });
  }, [ids, ready, assignments, field, toFormValue, setValue, source]);

  const setIds = React.useCallback(
    (next: Identifier[]) => setValue(source, next, { shouldDirty: true }),
    [setValue, source],
  );
  return { ids, setIds };
};
