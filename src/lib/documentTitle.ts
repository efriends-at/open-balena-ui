// Browser window titles: "<what you look at> - openBalena", derived from the route and the menu labels.

export const APP_TITLE = 'openBalena';

export type AdminRoute =
  | { kind: 'dashboard' }
  | { kind: 'resource'; resource: string; view: 'list' | 'create' | 'edit' | 'show'; id?: string }
  | { kind: 'other' };

const decode = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

/** react-admin's resource routes: /<resource>, /<resource>/create, /<resource>/<id>, /<resource>/<id>/show/... */
export const parseAdminRoute = (pathname: string, resources: readonly string[]): AdminRoute => {
  const segments = pathname.split('/').filter(Boolean).map(decode);
  if (!segments.length) return { kind: 'dashboard' };
  const [resource, second, third] = segments;
  if (!resources.includes(resource)) return { kind: 'other' };
  if (second === undefined) return { kind: 'resource', resource, view: 'list' };
  if (second === 'create') return { kind: 'resource', resource, view: 'create' };
  return { kind: 'resource', resource, view: third === 'show' ? 'show' : 'edit', id: second };
};

/** Menu label, with its menu group where the label alone is ambiguous ("Environment Vars"). */
export const resourceTitle = (label: string, parentLabel?: string): string =>
  parentLabel && parentLabel !== label ? `${parentLabel} › ${label}` : label;

const nameFields = [
  'device name',
  'app name',
  'username',
  'service name',
  'tag key',
  'label name',
  'name',
  'slug',
  'raw version',
  'commit',
  'uuid',
];

/** The field a person knows a record by, if it has one. */
export const recordDisplayName = (record: Record<string, unknown> | null | undefined): string | undefined => {
  if (!record) return undefined;
  for (const field of nameFields) {
    const value = record[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return undefined;
};

export const formatDocumentTitle = (...parts: (string | undefined | null | false)[]): string =>
  [...parts.filter((part): part is string => typeof part === 'string' && part.trim() !== ''), APP_TITLE].join(' - ');

/** Title of a route: list "Devices", create "Devices › Create", show "<name>", edit "<name> › Edit". */
export const routeTitle = (
  route: AdminRoute,
  label: string | undefined,
  record: Record<string, unknown> | null | undefined,
): string => {
  if (route.kind === 'dashboard') return formatDocumentTitle('System › Status');
  if (route.kind === 'other' || !label) return formatDocumentTitle();
  if (route.view === 'list') return formatDocumentTitle(label);
  if (route.view === 'create') return formatDocumentTitle(`${label} › Create`);
  const name = recordDisplayName(record) ?? `${label} #${route.id}`;
  return formatDocumentTitle(route.view === 'edit' ? `${name} › Edit` : name);
};
