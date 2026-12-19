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

// The list's "Manage columns" button sits at the right end of that same row (as in balenaCloud),
// not over the table where it would cover the last column's header.

const ColumnsButtonSlotContext = React.createContext<HTMLElement | null>(null);

export const ColumnsButtonSlotProvider = ColumnsButtonSlotContext.Provider;

export const ColumnsButtonSlot: React.FC<React.PropsWithChildren> = ({ children }) => {
  const slot = React.useContext(ColumnsButtonSlotContext);
  return slot ? (
    createPortal(children, slot)
  ) : (
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>{children}</div>
  );
};
