import { Box } from '@mui/material';
import * as React from 'react';
import { Login, LoginForm } from 'react-admin';
import LanguageMenu from './LanguageMenu';

export const LoginPage: React.FC = () => (
  <Login>
    <LoginForm />
    <Box sx={{ display: 'flex', justifyContent: 'center', pb: 1 }}>
      <LanguageMenu />
    </Box>
  </Login>
);
