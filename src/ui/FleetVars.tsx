import * as React from 'react';
import { FunctionField, SearchInput, TextField } from 'react-admin';
import { Datagrid } from './emptyAwareList';
import { CreateDialogButton, DialogListActions } from './FormDialog';
import MergedList from './MergedList';
import { DeleteSelectedRecords, RecordRowActions, type EditForms } from './MergedRowActions';
import { ValueChip } from './ValueChip';
import { DeviceOnlyVariables, OverridesOf } from './VarOverrides';
import { deleteFleetVarsMessage, type FleetVarRow, type FleetVarScope } from '../lib/fleetVarRows';
import { fleetResource, hasServiceColumn } from '../lib/varOverrides';
import { t, tn } from '../i18n';

/**
 * Fleet page "Config Vars", "Env Vars" and "Tags": the regular list over the fleet's own records,
 * with the number of devices overriding each of them.
 */
export const FleetVars: React.FC<
  FleetVarScope & {
    /** the popup for a new record */
    create: Pick<React.ComponentProps<typeof CreateDialogButton>, 'title' | 'form' | 'resource' | 'transform'>;
    editForms: EditForms;
  }
> = ({ kind, fleetId, create, editForms }) => {
  const withServices = hasServiceColumn(kind);
  const noun = kind === 'tag' ? 'tag' : 'variable';
  return (
    <MergedList
      resource={fleetResource(kind).resource}
      settingsKey={`fleet vars.${kind}`}
      meta={{ fleetVars: { kind, fleetId } }}
      sort={{ field: 'name', order: 'ASC' }}
      perPage={25}
      filters={[
        <SearchInput key='search' source={`#name,value${withServices ? ',service name' : ''}@ilike`} alwaysOn />,
      ]}
      actions={<DialogListActions {...create} record={{ application: fleetId }} />}
      bulkActions={
        <DeleteSelectedRecords
          noun={noun}
          content={(count) =>
            deleteFleetVarsMessage(
              kind,
              kind === 'tag'
                ? tn(count, 'the %{count} selected tag', 'the %{count} selected tags')
                : tn(count, 'the %{count} selected variable', 'the %{count} selected variables'),
            )
          }
        />
      }
    >
      <DeviceOnlyVariables kind={kind} fleetId={fleetId} />
      <Datagrid size='medium' rowClick={false}>
        <TextField label='Name' source='name' />
        {withServices ? <TextField label='Service' source='service name' /> : null}
        <FunctionField label='Value' source='value' render={(row: FleetVarRow) => <ValueChip value={row.value} />} />
        <FunctionField
          label='Overrides'
          sortable={false}
          render={({ name, ref }: FleetVarRow) => (
            <OverridesOf kind={ref.kind} fleetId={fleetId} serviceId={ref.serviceId} name={name} />
          )}
        />
        <RecordRowActions<FleetVarRow>
          recordOf={(row) => row.ref}
          editForms={editForms}
          noun={noun}
          content={(row) =>
            deleteFleetVarsMessage(
              kind,
              t(kind === 'tag' ? 'the tag %{name} = "%{value}"' : 'the variable %{name} = "%{value}"', {
                name: row.name,
                value: row.value,
              }),
            )
          }
        />
      </Datagrid>
    </MergedList>
  );
};

export default FleetVars;
