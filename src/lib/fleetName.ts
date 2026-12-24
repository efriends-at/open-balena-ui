import { t } from '../i18n';

/** A fleet's name; its id while the fleets are not loaded, or if the user cannot see it. */
export const fleetName = (fleets: Array<Record<string, unknown> | undefined> | undefined, id: number): string =>
  String(fleets?.find((fleet) => fleet?.id === id)?.['app name'] || t('Fleet %{id}', { id }));
