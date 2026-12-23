import * as React from 'react';
import { useListContext } from 'react-admin';
import { FLEET_TYPE_FILTER, fleetTypeLabels, fleetTypes, type FleetType } from '../lib/fleetType';
import { ChoiceButtons } from './ChoiceButtons';
import { t } from '../i18n';

const choices = [
  { value: 'all' as const, label: t('All') },
  ...fleetTypes.map((value) => ({ value, label: fleetTypeLabels[value] })),
];

// Quick filter by fleet type (own fleets / OS / supervisor / blocks) for lists that mix them, such
// as the releases. "All" removes the filter.
export const FleetTypeFilter: React.FC<{ source?: string; alwaysOn?: boolean }> = () => {
  const { filterValues, setFilters } = useListContext();
  const value = (filterValues?.[FLEET_TYPE_FILTER] as FleetType | undefined) ?? 'all';
  const change = (next: FleetType | 'all') => {
    const { [FLEET_TYPE_FILTER]: _old, ...rest } = filterValues ?? {};
    setFilters(next === 'all' ? rest : { ...rest, [FLEET_TYPE_FILTER]: next }, undefined, false);
  };
  return <ChoiceButtons label={t('fleet type')} choices={choices} value={value} onChange={change} />;
};

export default FleetTypeFilter;
