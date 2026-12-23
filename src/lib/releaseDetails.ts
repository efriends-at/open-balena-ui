import { tn } from '../i18n';

// Formatting for the release detail page.

const inUnit = (count: number, unit: 'hour' | 'minute' | 'second') =>
  tn(count, `%{count} ${unit}`, `%{count} ${unit}s`);

/** "3 minutes, 57 seconds" between two timestamps; '' when one is missing or the order is wrong. */
export const formatDuration = (start: unknown, end: unknown): string => {
  if (!start || !end) return '';
  const ms = new Date(String(end)).getTime() - new Date(String(start)).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${inUnit(hours, 'hour')}, ${inUnit(minutes, 'minute')}`;
  if (minutes > 0) return `${inUnit(minutes, 'minute')}, ${inUnit(seconds, 'second')}`;
  return inUnit(seconds, 'second');
};

/** "412 MB" (decimal units, as balenaCloud shows them); '' when not a size. */
export const formatBytes = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '';
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit += 1;
  }
  const digits = unit > 0 && size < 10 ? 1 : 0;
  return `${size.toFixed(digits)} ${units[unit]}`;
};

// ESC [ ... letter (colour and cursor codes in builder output)
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

/** A build log as plain text: no terminal colour codes, Windows line ends as \n. */
export const cleanBuildLog = (log: unknown): string =>
  typeof log === 'string' ? log.replace(ANSI, '').replace(/\r\n?/g, '\n') : '';
