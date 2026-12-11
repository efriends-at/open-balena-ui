import * as React from 'react';
import { useListContext } from 'react-admin';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import { FLEET_TYPE_FILTER, fleetTypeLabels, fleetTypes, type FleetType } from '../lib/fleetType';

// Quick filter by fleet type (own fleets / OS / supervisor / blocks) for lists that mix them, such
// as the releases. "All" removes the filter.
export const FleetTypeFilter: React.FC<{ source?: string; alwaysOn?: boolean }> = () => {
  const { filterValues, setFilters } = useListContext();
  const value = (filterValues?.[FLEET_TYPE_FILTER] as FleetType | undefined) ?? 'all';
  const change = (next: string | null) => {
    if (!next) return;
    const { [FLEET_TYPE_FILTER]: _old, ...rest } = filterValues ?? {};
    setFilters(next === 'all' ? rest : { ...rest, [FLEET_TYPE_FILTER]: next }, undefined, false);
  };
  return (
    <ToggleButtonGroup
      exclusive
      size='small'
      value={value}
      onChange={(_, next) => change(next)}
      aria-label='fleet type'
      sx={{ '& .MuiToggleButton-root': { height: 32, px: 1.5, textTransform: 'none' } }}
    >
      <ToggleButton value='all'>All</ToggleButton>
      {fleetTypes.map((type) => (
        <ToggleButton key={type} value={type}>
          {fleetTypeLabels[type]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
};

export default FleetTypeFilter;
