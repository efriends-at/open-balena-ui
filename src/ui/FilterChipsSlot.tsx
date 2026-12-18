import * as React from 'react';
import { createPortal } from 'react-dom';

// Active filter chips go into one row below the list toolbar (AppList reserves its height, so the
// table does not move when a filter is set or removed). A filter renders its chips through
// <FilterChips>; outside AppList (no slot) they stay where the filter is.

const FilterChipsSlotContext = React.createContext<HTMLElement | null>(null);

export const FilterChipsSlotProvider = FilterChipsSlotContext.Provider;

export const FilterChips: React.FC<React.PropsWithChildren> = ({ children }) => {
  const slot = React.useContext(FilterChipsSlotContext);
  return slot ? createPortal(children, slot) : <>{children}</>;
};
