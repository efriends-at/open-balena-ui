import { hashSync } from 'bcrypt-ts';
import { isPasswordWithinBcryptLimit, MAX_PASSWORD_BYTES } from './passwordPolicy';
import { t } from '../i18n';

export const hashPassword = (password: string): string => {
  if (!isPasswordWithinBcryptLimit(password)) {
    throw new Error(t('Passwords cannot exceed %{max} UTF-8 bytes.', { max: MAX_PASSWORD_BYTES }));
  }
  return hashSync(password, 10).replace(/^\$2a\$/, '$2b$');
};
