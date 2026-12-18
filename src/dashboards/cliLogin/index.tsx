import * as React from 'react';
import { Alert, Box, Button, Card, CardActions, CardContent, Stack, Typography } from '@mui/material';
import TerminalIcon from '@mui/icons-material/Terminal';
import { Loading, useAuthenticated, useGetIdentity, useLogout } from 'react-admin';
import { useLocation, useNavigate } from 'react-router-dom';
import authProvider from '../../authProvider/openbalenaAuthProvider';
import { isTokenExpired, parseCliCallback } from '../../lib/cliLogin';

// `balena login --web` lands here (<dashboard>/login/cli/<callback>). After an explicit click the
// session token is POSTed as form field `token` to the CLI's loopback callback (see lib/cliLogin).
const CliLogin: React.FC = () => {
  useAuthenticated(); // not logged in -> /login, then back here
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useLogout();
  const { identity, isPending } = useGetIdentity();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [sent, setSent] = React.useState(false);

  // window.location keeps the escapes exactly as the CLI sent them; the router's copy may be decoded
  const callback = parseCliCallback(window.location.pathname) ?? parseCliCallback(location.pathname);
  const { jwt, object } = authProvider.getSession();
  const expired = isTokenExpired(object.exp);

  React.useEffect(() => {
    if (jwt && expired) {
      void logout(undefined, '/login', true); // log in again, then come back here
    }
  }, [jwt, expired, logout]);

  if (!jwt || expired || isPending) {
    return <Loading />;
  }

  const authorize = (): void => {
    setSent(true);
    formRef.current?.submit();
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 2 }}>
      <Card sx={{ maxWidth: 520, width: '100%' }}>
        <CardContent>
          <Stack direction='row' spacing={1} alignItems='center' sx={{ mb: 2 }}>
            <TerminalIcon />
            <Typography variant='h5'>Authorize balena CLI</Typography>
          </Stack>
          {callback ? (
            <>
              <Typography sx={{ mb: 1 }}>
                The balena CLI on this computer asks to log in as <strong>{identity?.fullName ?? 'you'}</strong>.
              </Typography>
              <Typography variant='body2' color='text.secondary'>
                It gets your session token and can then do everything you can. Only continue if you just ran{' '}
                <code>balena login</code> yourself.
              </Typography>
              <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
                Callback: <code>{callback.href}</code>
              </Typography>
              <form ref={formRef} method='post' action={callback.href} style={{ display: 'none' }}>
                <input type='hidden' name='token' value={jwt} />
              </form>
            </>
          ) : (
            <Alert severity='error'>
              This is not a valid balena CLI login link. Only callbacks to http://127.0.0.1 or http://localhost on /auth
              are accepted. Run <code>balena login --web</code> again.
            </Alert>
          )}
        </CardContent>
        <CardActions sx={{ justifyContent: 'flex-end', gap: 1, px: 2, pb: 2 }}>
          <Button variant='outlined' onClick={() => navigate('/')}>
            Cancel
          </Button>
          {callback ? (
            <Button variant='contained' onClick={authorize} disabled={sent}>
              Authorize
            </Button>
          ) : null}
        </CardActions>
      </Card>
    </Box>
  );
};

export default CliLogin;
