import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import * as React from 'react';
import { AutocompleteInput, ReferenceInput, useListContext } from 'react-admin';
import { t } from '../i18n';

const actorTypeOptions = [
  { id: 'user', name: t('User'), reference: 'user', optionText: 'username' },
  { id: 'device', name: t('Device'), reference: 'device', optionText: 'device name' },
  { id: 'fleet', name: t('Fleet'), reference: 'application', optionText: 'app name' },
] as const;

type ActorType = (typeof actorTypeOptions)[number]['id'] | '';

export interface ActorFilterProps {
  /** The source field to filter on (defaults to 'is of-actor') */
  source?: string;
  /** Label for the type selector (defaults to t('Assigned To')) */
  label?: string;
  /** Whether this filter should always be visible */
  alwaysOn?: boolean;
}

const ActorFilter: React.FC<ActorFilterProps> = ({
  source = 'is of-actor',
  label = t('Assigned To'),
  // alwaysOn is used by react-admin's List component to determine filter visibility
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  alwaysOn,
}) => {
  const [actorType, setActorType] = React.useState<ActorType>('');
  const { filterValues, setFilters } = useListContext();

  const handleTypeChange = (newType: ActorType) => {
    setActorType(newType);
    // Clear the actor filter when type changes
    const restFilters = { ...filterValues };
    delete (restFilters as Record<string, unknown>)[source];
    setFilters(restFilters);
  };

  const selectedTypeConfig = actorTypeOptions.find((opt) => opt.id === actorType);

  // compact like the search box: placeholders instead of labels, one 32px line
  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
      <FormControl size='small' sx={{ minWidth: 150 }}>
        <Select
          value={actorType}
          size='small'
          displayEmpty
          inputProps={{ 'aria-label': label }}
          renderValue={(value) =>
            value ? (
              (actorTypeOptions.find((opt) => opt.id === value)?.name ?? value)
            ) : (
              <Box component='span' sx={{ color: 'text.disabled' }}>
                {label}
              </Box>
            )
          }
          onChange={(e) => handleTypeChange(e.target.value as ActorType)}
        >
          <MenuItem value=''>
            <em>{t('Any')}</em>
          </MenuItem>
          {actorTypeOptions.map((opt) => (
            <MenuItem key={opt.id} value={opt.id}>
              {opt.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      {selectedTypeConfig && (
        <ReferenceInput source={source} reference={selectedTypeConfig.reference}>
          <AutocompleteInput
            optionText={selectedTypeConfig.optionText}
            optionValue='actor'
            label={false}
            helperText={false}
            size='small'
            TextFieldProps={{ placeholder: t('Select %{name}', { name: selectedTypeConfig.name }), hiddenLabel: true }}
            sx={{ minWidth: 200, mt: 0 }}
            filterToQuery={(searchText) => ({
              [`${selectedTypeConfig.optionText}@ilike`]: searchText,
            })}
          />
        </ReferenceInput>
      )}
    </Box>
  );
};

export default ActorFilter;
