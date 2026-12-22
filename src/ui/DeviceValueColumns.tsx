import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { FunctionField, useDataProvider, useGetManyAggregate, useRecordContext } from 'react-admin';
import { ValueChip } from './ValueChip';
import { fleetValueLookup, loadFleetValues } from '../lib/fleetValues';
import { fleetResource, hasServiceColumn, refId, type FleetVarKind } from '../lib/varOverrides';

// The value columns of the lists of device variables and tags: the fleet's value and the device's
// own. The API has no relation between the two, so the fleet's is looked up for the shown rows.

/** A referenced record; the requests of all rows are combined into one. */
const useReferenced = (resource: string, id: number | undefined) =>
  useGetManyAggregate(resource, { ids: id == null ? [] : [id] }, { enabled: id != null }).data?.[0];

const FleetValueField: React.FC<{ kind: FleetVarKind; label: string; sortable: false }> = ({ kind }) => {
  const record = useRecordContext<Record<string, any>>();
  const dataProvider = useDataProvider();
  // a variable of one service names its install on the device
  const install = useReferenced('service install', refId(record?.['service install']));
  const device = useReferenced('device', refId(record?.device ?? install?.device));
  const fleetId = refId(device?.['belongs to-application']);
  const { data: values } = useQuery({
    queryKey: ['fleet-values', hasServiceColumn(kind) ? 'env' : kind, fleetId],
    queryFn: () => loadFleetValues(dataProvider, kind, fleetId!),
    enabled: fleetId != null,
    staleTime: 30_000,
  });
  const valueOf = React.useMemo(() => values && fleetValueLookup(values), [values]);
  if (!record) return null;
  return (
    <ValueChip value={valueOf?.(record[fleetResource(kind).nameField], refId(install?.['installs-service']))?.value} />
  );
};

/** To put among a Datagrid's columns. */
export const deviceValueColumns = (kind: FleetVarKind): React.ReactElement[] => [
  <FleetValueField key='fleet value' label='Fleet Value' kind={kind} sortable={false} />,
  <FunctionField
    key='device value'
    label='Device Value'
    source='value'
    render={({ value }: { value?: string | null }) => <ValueChip value={value} />}
  />,
];
