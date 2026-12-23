import TranslateIcon from '@mui/icons-material/Translate';
import { IconButton, Menu, MenuItem, Tooltip } from '@mui/material';
import * as React from 'react';
import { t, changeLanguage, language, LANGUAGES, type Language } from '../i18n';

/** The choice of the language; a change reloads the page. */
export const LanguageMenu: React.FC = () => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  return (
    <>
      <Tooltip title={t('Language')} enterDelay={300}>
        <IconButton
          color='inherit'
          aria-label={t('Language')}
          aria-haspopup='menu'
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <TranslateIcon fontSize='inherit' />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={close}>
        {(Object.keys(LANGUAGES) as Language[]).map((code) => (
          <MenuItem
            key={code}
            lang={code}
            selected={code === language}
            onClick={() => (code === language ? close() : changeLanguage(code))}
          >
            {LANGUAGES[code]}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

export default LanguageMenu;
