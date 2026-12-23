import { t } from '../i18n';

export const MAX_PASSWORD_BYTES = 72;

export const passwordByteLength = (password: string): number => new TextEncoder().encode(password).length;

export const isPasswordWithinBcryptLimit = (password: unknown): password is string =>
  typeof password === 'string' && passwordByteLength(password) <= MAX_PASSWORD_BYTES;

export const isValidPassword = (password: unknown): password is string =>
  isPasswordWithinBcryptLimit(password) &&
  password.length >= 8 &&
  /[a-z]/.test(password) &&
  /[A-Z]/.test(password) &&
  /\d/.test(password) &&
  /[^A-Za-z0-9]/.test(password);

export const maxPasswordBytes = (password: string | undefined): string | undefined =>
  password != null && !isPasswordWithinBcryptLimit(password)
    ? t('Password must be at most %{max} UTF-8 bytes', { max: MAX_PASSWORD_BYTES })
    : undefined;

/** The rules as react-password-checklist shows them. */
export const passwordRuleMessages = {
  minLength: t('Password has at least 8 characters.'),
  specialChar: t('Password has special characters.'),
  number: t('Password has a number.'),
  capitalAndLowercase: t('Password contains at least one uppercase and lowercase characters.'),
};
