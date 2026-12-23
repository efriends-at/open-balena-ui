import type { I18nProvider } from 'react-admin';
import polyglotI18nProvider from 'ra-i18n-polyglot';
import english from 'ra-language-english';
import { language, t } from '.';
import { germanReactAdmin } from './germanReactAdmin';

const reactAdmin = polyglotI18nProvider(() => (language === 'de' ? germanReactAdmin : english), language);

/**
 * react-admin's own texts (`ra.…`) and everything it translates itself: the labels of columns and
 * inputs, the resources' names. Those stay plain English in the code (a list's stored column choice
 * refers to them) and are looked up like t() does.
 */
export const i18nProvider: I18nProvider = {
  ...reactAdmin,
  translate: (key, options) =>
    key.startsWith('ra.') ? reactAdmin.translate(key, options) : t(options?._ ?? key, options),
};
