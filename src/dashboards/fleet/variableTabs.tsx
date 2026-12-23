import * as React from 'react';
import {
  FormDataConsumer,
  SimpleForm,
  required,
  useRecordContext,
  useResourceContext,
  useUnique,
  type SimpleFormProps,
} from 'react-admin';
import { FleetConfigVarCreateForm, FleetConfigVarEditForm } from '../../components/fleetConfigVar';
import { FleetEnvVarEditForm } from '../../components/fleetEnvVar';
import { FleetTagCreateForm, FleetTagEditForm } from '../../components/fleetTag';
import { ServiceEnvVarEditForm } from '../../components/serviceEnvVar';
import { newFleetEnvVar } from '../../lib/fleetVarRows';
import { ALL_SERVICES_CHOICE } from '../../lib/newEnvVar';
import { ALL_SERVICES, fleetResource } from '../../lib/varOverrides';
import FleetVars from '../../ui/FleetVars';
import JsonValueInput from '../../ui/JsonValueInput';
import { SelectFleetService } from '../../ui/SelectService';
import VarNameInput from '../../ui/VarNameInput';
import { t } from '../../i18n';

// The fleet page's tabs with the fleet's variables and tags.

/** A new environment variable of the fleet, for all services or for one (its record names the fleet). */
const FleetEnvVarForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => {
  const fleet = useRecordContext()?.application;
  // the resource follows the chosen service
  const resource = useResourceContext() ?? fleetResource('env').resource;
  const unique = useUnique({ resource });
  return (
    <SimpleForm {...props}>
      <SelectFleetService
        label={t('Service')}
        source='service'
        fleet={fleet}
        allServices={{ id: ALL_SERVICES_CHOICE, name: ALL_SERVICES }}
        defaultValue={ALL_SERVICES_CHOICE}
        fullWidth
        validate={required()}
      />
      <FormDataConsumer>
        {({ formData: { service } }) => (
          <VarNameInput
            resource={resource}
            validate={[
              required(),
              unique({
                filter: resource === fleetResource('service').resource ? { service } : { application: fleet },
                message: t('This variable is already present for this fleet and service'),
              }),
            ]}
          />
        )}
      </FormDataConsumer>
      <JsonValueInput label={t('Value')} source='value' validate={required()} />
    </SimpleForm>
  );
};

interface TabProps {
  fleetId: number;
}

export const FleetConfigVars: React.FC<TabProps> = ({ fleetId }) => (
  <FleetVars
    kind='config'
    fleetId={fleetId}
    create={{ title: t('Create Fleet Config Var'), form: <FleetConfigVarCreateForm /> }}
    editForms={{
      [fleetResource('config').resource]: { title: t('Edit Fleet Config Var'), form: <FleetConfigVarEditForm /> },
    }}
  />
);

export const FleetEnvVars: React.FC<TabProps> = ({ fleetId }) => (
  <FleetVars
    kind='env'
    fleetId={fleetId}
    create={{ title: t('Create Fleet Environment Var'), form: <FleetEnvVarForm />, ...newFleetEnvVar }}
    editForms={{
      [fleetResource('env').resource]: { title: t('Edit Fleet Environment Var'), form: <FleetEnvVarEditForm /> },
      [fleetResource('service').resource]: {
        title: t('Edit Service Environment Var'),
        form: <ServiceEnvVarEditForm />,
      },
    }}
  />
);

export const FleetTags: React.FC<TabProps> = ({ fleetId }) => (
  <FleetVars
    kind='tag'
    fleetId={fleetId}
    create={{ title: t('Create Fleet Tag'), form: <FleetTagCreateForm /> }}
    editForms={{ [fleetResource('tag').resource]: { title: t('Edit Fleet Tag'), form: <FleetTagEditForm /> } }}
  />
);
