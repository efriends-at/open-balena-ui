import { AppBar as RaAppBar, AppBarProps, UserMenu } from 'react-admin';
import { Box, Toolbar } from '@mui/material';
import React from 'react';
import { Breadcrumbs } from './Breadcrumbs';
import ThemePreferenceToggle from './ThemePreferenceToggle';
import QuietLoadingIndicator from './QuietLoadingIndicator';
import { APP_BAR_HEIGHT } from './layoutSizes';

const AppHeader: React.FC<AppBarProps> = ({ userMenu, ...rest }) => {
  const resolvedUserMenu = userMenu === false ? null : React.isValidElement(userMenu) ? userMenu : <UserMenu />;

  return (
    <RaAppBar {...rest} toolbar={false} userMenu={false}>
      <Toolbar
        variant='dense'
        disableGutters
        sx={{
          minHeight: APP_BAR_HEIGHT,
          gap: 1,
          px: 0,
          display: 'flex',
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
            gap: 1,
            mr: 2,
            ml: 2,
          }}
        >
          <QuietLoadingIndicator sx={{ color: 'inherit' }} />
          <ThemePreferenceToggle />
          {resolvedUserMenu}
        </Box>
      </Toolbar>
    </RaAppBar>
  );
};

export default AppHeader;
