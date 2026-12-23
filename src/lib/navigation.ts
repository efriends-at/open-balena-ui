import type * as React from 'react';
import { t } from '../i18n';

// Where a list belongs, read from the `options` of the resources in App.tsx: the side menu, the tabs
// above the lists, the breadcrumbs and the window titles all come from there.

export interface NavigationOptions {
  label?: string;
  /** label in the menu and the breadcrumbs, where it differs ("All Devices") */
  menuLabel?: string;
  /** a group of the menu: a click opens and closes it */
  isMenuParent?: boolean;
  /** open while the page is in no group (the start page) */
  openByDefault?: boolean;
  /** the list a group's name leads to in the breadcrumbs */
  menuRoute?: string;
  /** the menu group an entry, or another group, is in */
  menuParent?: string;
  /** not in the menu: a tab above the list of this resource */
  tabOf?: string;
  /** the entry of the start page, which is no list */
  isStartPage?: boolean;
  globalAdminOnly?: boolean;
}

export interface Definition {
  name: string;
  icon?: React.ComponentType<any>;
  hasList?: boolean;
  options?: NavigationOptions;
}

export type Definitions = Record<string, Definition>;

export interface Crumb {
  label: string;
  /** without it: a menu group that has no page */
  to?: string;
}

const optionsOf = (definitions: Definitions, name: string): NavigationOptions => definitions[name]?.options ?? {};

export const listUrl = (resource: string): string => `/${encodeURIComponent(resource)}`;

const menuLabel = (definitions: Definitions, name: string): string => {
  const { menuLabel: own, label } = optionsOf(definitions, name);
  return t(own ?? label ?? name);
};

/** Name of a resource in titles, with its list where the label alone is ambiguous: "Devices › Config Vars". */
export const resourceLabel = (definitions: Definitions, name: string): string => {
  const { label = name, tabOf } = optionsOf(definitions, name);
  return tabOf ? `${resourceLabel(definitions, tabOf)} › ${t(label)}` : t(label);
};

/** The menu groups around an entry, outermost first. */
export const menuGroupsOf = (definitions: Definitions, name: string): string[] => {
  const { menuParent, tabOf } = optionsOf(definitions, name);
  if (tabOf) return menuGroupsOf(definitions, tabOf);
  return menuParent ? [...menuGroupsOf(definitions, menuParent), menuParent] : [];
};

/** The lists shown as tabs together with this one, itself included; empty when it stands alone. */
export const listTabsOf = (definitions: Definitions, name: string): { name: string; label: string }[] => {
  const main = optionsOf(definitions, name).tabOf ?? name;
  const tabs = Object.keys(definitions).filter((other) => optionsOf(definitions, other).tabOf === main);
  return tabs.length
    ? [main, ...tabs].map((tab) => ({ name: tab, label: t(optionsOf(definitions, tab).label ?? tab) }))
    : [];
};

const groupCrumb = (definitions: Definitions, name: string): Crumb => {
  const { menuRoute } = optionsOf(definitions, name);
  return { label: menuLabel(definitions, name), ...(menuRoute !== undefined && { to: listUrl(menuRoute) }) };
};

/** The way to a list: System › Software › Releases › Tags. */
export const listCrumbs = (definitions: Definitions, name: string): Crumb[] => {
  const { tabOf, label = name } = optionsOf(definitions, name);
  if (tabOf) return [...listCrumbs(definitions, tabOf), { label: t(label), to: listUrl(name) }];
  const groups = menuGroupsOf(definitions, name).map((group) => groupCrumb(definitions, group));
  // a group that opens this very list is already the list's crumb: "Fleets", not "Fleets › All Fleets"
  if (groups[groups.length - 1]?.to === listUrl(name)) return groups;
  return [...groups, { label: menuLabel(definitions, name), to: listUrl(name) }];
};

export const startPageCrumbs = (definitions: Definitions): Crumb[] =>
  Object.keys(definitions)
    .filter((name) => optionsOf(definitions, name).isStartPage)
    .map((name) => ({ label: menuLabel(definitions, name), to: '/' }));
