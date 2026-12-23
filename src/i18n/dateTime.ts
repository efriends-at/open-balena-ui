import dateFormat from 'dateformat';
import { language, tn } from '.';

/** For toLocaleString & co.: English keeps the format of the browser. */
export const dateLocale: string | undefined = language === 'en' ? undefined : language;

export const formatDateTime = (date: Date): string =>
  language === 'en' ? dateFormat(date) : date.toLocaleString(language, { dateStyle: 'medium', timeStyle: 'medium' });

const UNITS = [
  { ms: 86_400_000, one: '%{count} day', other: '%{count} days' },
  { ms: 3_600_000, one: '%{count} hour', other: '%{count} hours' },
  { ms: 60_000, one: '%{count} minute', other: '%{count} minutes' },
];

/** How long ago a date is, in its largest unit: "3 hours". */
export const formatElapsedDuration = (since: Date): string => {
  const elapsed = Math.max(0, Date.now() - since.getTime());
  const { ms, one, other } = UNITS.find((unit) => elapsed >= unit.ms) ?? UNITS[UNITS.length - 1];
  return tn(Math.floor(elapsed / ms), one, other);
};
