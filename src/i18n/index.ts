import { german } from './german';

// The English text in the code is the key: t('Save'). A text without a translation stays English.
// The language is read once at the start and a change reloads the page, so that t() works everywhere,
// also outside of components and in constants of a module.

export const LANGUAGES = { en: 'English', de: 'Deutsch' } as const;
export type Language = keyof typeof LANGUAGES;

const COOKIE = 'obui_language';
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60; // the longest browsers accept

export const languageFromCookie = (cookies: string): Language => {
  const value = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`).exec(cookies)?.[1];
  return value && Object.prototype.hasOwnProperty.call(LANGUAGES, value) ? (value as Language) : 'en';
};

export const language: Language = typeof document === 'undefined' ? 'en' : languageFromCookie(document.cookie ?? '');

export const changeLanguage = (next: Language): void => {
  document.cookie = `${COOKIE}=${next}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax`;
  window.location.reload();
};

const catalogs: Record<Language, Record<string, string>> = { en: {}, de: german };

export type Values = Record<string, unknown>;

const insert = (text: string, values?: Values): string =>
  values ? text.replace(/%\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole)) : text;

export const translate = (to: Language, text: string, values?: Values): string =>
  insert(Object.prototype.hasOwnProperty.call(catalogs[to], text) ? catalogs[to][text] : text, values);

/** The text in the user's language; `%{name}` is replaced by the value `name`. */
export const t = (text: string, values?: Values): string => translate(language, text, values);

/** t() for a text with a number: tn(n, '%{count} device', '%{count} devices'). */
export const tn = (count: number, one: string, other: string, values?: Values): string =>
  t(count === 1 ? one : other, { count, ...values });

/** t() for a sentence with links or elements in it, as the list of its parts in the language's order. */
export const tParts = <T>(text: string, parts: Record<string, T>, values?: Values): (string | T)[] =>
  t(text)
    .split(/%\{(\w+)\}/)
    .map((part, index) => (index % 2 ? (part in parts ? parts[part] : String(values?.[part])) : part))
    .filter((part) => part !== '');

/** A field's title within a sentence: "Edit device name", but "Gerätename bearbeiten". */
export const inSentence = (title: string): string => (language === 'en' ? title.toLowerCase() : title);
