import { AppBar as RaAppBar, AppBarProps, UserMenu } from 'react-admin';
import { Box, Toolbar } from '@mui/material';
import React from 'react';
import { Breadcrumbs } from './Breadcrumbs';
import LanguageMenu from './LanguageMenu';
import ThemePreferenceToggle from './ThemePreferenceToggle';
import ProcessMenu from './ProcessMenu';
import QuietLoadingIndicator from './QuietLoadingIndicator';
import { APP_BAR_HEIGHT } from './layoutSizes';
import { contentScrollTop, onContentScroll } from '../lib/contentScroll';

/** the shadow is complete after this way */
const SHADOW_SCROLL = 120;
const SHADOW_STEPS = 24;

const shadowStrength = () => Math.round(Math.min(contentScrollTop() / SHADOW_SCROLL, 1) * SHADOW_STEPS) / SHADOW_STEPS;

/** The bar's shadow on the content that is scrolled behind it: the further, the stronger. */
const ScrollShadow: React.FC = () => {
  const strength = React.useSyncExternalStore(onContentScroll, shadowStrength);
  return (
    <Box
      aria-hidden
      style={{ opacity: strength }}
      sx={{
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 0,
        height: 12,
        pointerEvents: 'none',
        background: ({ palette }) =>
          `linear-gradient(rgba(0, 0, 0, ${palette.mode === 'dark' ? 0.55 : 0.25}), rgba(0, 0, 0, 0))`,
        transition: 'opacity 250ms ease-out',
      }}
    />
  );
};

const AppHeader: React.FC<AppBarProps> = ({ userMenu, ...rest }) => {
  const resolvedUserMenu = userMenu === false ? null : React.isValidElement(userMenu) ? userMenu : <UserMenu />;

  return (
    <RaAppBar {...rest} position='relative' toolbar={false} userMenu={false}>
      <Toolbar
        variant='dense'
        disableGutters
        sx={{
          minHeight: APP_BAR_HEIGHT,
          columnGap: 1,
          px: 0,
          display: 'flex',
          // without room for both, the trail goes below the buttons
          flexWrap: 'wrap-reverse',
          alignItems: 'center',
          width: '100%',
          flexGrow: 1,
        }}
      >
        <Breadcrumbs />
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexShrink: 0,
            minHeight: APP_BAR_HEIGHT,
            gap: 1,
            mr: 2,
            ml: 'auto',
            pl: 2,
          }}
        >
          <QuietLoadingIndicator sx={{ color: 'inherit' }} />
          <ProcessMenu />
          <LanguageMenu />
          <ThemePreferenceToggle />
          {resolvedUserMenu}
        </Box>
      </Toolbar>
      <ScrollShadow />
    </RaAppBar>
  );
};

export default AppHeader;
