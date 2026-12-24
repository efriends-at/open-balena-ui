import type { Store } from 'react-admin';

// What the user chose for a view (a list, by its `settingsKey` or resource): kept in react-admin's store
// (localStorage) and, unlike its filters and other list state, also after signing out.

const COLUMNS = 'columns.';
const PER_PAGE = 'perPage.';

export const columnsStoreKey = (view: string | undefined) => `${COLUMNS}${view ?? 'unknown'}`;
export const perPageStoreKey = (view: string | undefined) => `${PER_PAGE}${view ?? 'unknown'}`;

const isViewSetting = (key: string) => key.startsWith(COLUMNS) || key.startsWith(PER_PAGE);

/** The store, whose reset (react-admin's sign-out, also when the session ends) leaves the view settings. */
export const keepViewSettings = (store: Store): Store => ({
  ...store,
  reset: () =>
    Object.keys(store.listItems?.() ?? {})
      .filter((key) => !isViewSetting(key))
      .forEach((key) => store.removeItem(key)),
});
