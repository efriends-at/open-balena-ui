import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import TerminalIcon from '@mui/icons-material/Terminal';
import { Alert, Box, GlobalStyles, IconButton, LinearProgress, Stack, Tooltip } from '@mui/material';
import React from 'react';
import { useAuthProvider } from 'react-admin';
import type { OpenBalenaAuthProvider } from '../authProvider/openbalenaAuthProvider';
import type { ResourceRecord } from '../types/resource';
import { RemoteTerminalTab, type TerminalStatus, type TerminalTarget } from './RemoteTerminalTab';
import { RemoteFileTransfer } from './RemoteFileTransfer';
import { useRemoteActivity } from '../lib/remoteActivity';
import { deviceServiceTerminalTargets, getServiceColors } from '../lib/deviceServicePresentation';
import { useDeviceContainers } from './useDeviceContainers';
import { useDeviceServicePresentation } from './useDeviceServicePresentation';
import { ServiceBadge } from './ServiceBadge';
import { Panel, usePanelOpen, type PanelMaximize } from './Panel';
import { usePanelMaximize } from './PanelMaximize';
import { t } from '../i18n';

interface BuiltInDeviceConnectProps {
  record: ResourceRecord;
}
interface SessionTab {
  id: number;
  status: TerminalStatus;
  label: string;
}

const Session: React.FC<{
  tab: SessionTab;
  active: boolean;
  expanded: boolean;
  token: string;
  deviceUuid: string;
  targets: TerminalTarget[];
  update: (id: number, status: TerminalStatus, label: string) => void;
}> = ({ tab, update, ...props }) => {
  const onStatus = React.useCallback(
    (status: TerminalStatus, label: string) => update(tab.id, status, label),
    [tab.id, update],
  );
  return <RemoteTerminalTab {...props} onStatus={onStatus} />;
};

export const BuiltInDeviceConnect: React.FC<BuiltInDeviceConnectProps> = ({ record }) => {
  const authProvider = useAuthProvider<OpenBalenaAuthProvider>();
  const presentation = useDeviceServicePresentation(record);
  const { debugContainers } = useDeviceContainers(record);
  const targets = deviceServiceTerminalTargets(presentation.services, debugContainers);
  const [tabs, setTabs] = React.useState<SessionTab[]>([{ id: 1, status: 'disconnected', label: t('Host OS') }]);
  const [active, setActive] = React.useState(1);
  useRemoteActivity(tabs.some(({ status }) => status !== 'disconnected'));
  const nextId = React.useRef(2);
  const [fullscreen, setFullscreen] = React.useState(false);
  // inside the device view: collapsible, maximized within the page (below the tab bar);
  // elsewhere (the connect dialog): always open, maximized to fullscreen
  const inPage = usePanelMaximize('terminal');
  const collapsible = usePanelOpen('terminal');
  const maximize: PanelMaximize = inPage ?? {
    active: fullscreen,
    toggle: () => setFullscreen(!fullscreen),
    height: '100dvh',
  };
  const expanded = maximize.active;
  const token = authProvider?.getSession().jwt ?? '';
  const deviceUuid = typeof record.uuid === 'string' ? record.uuid : '';

  React.useEffect(() => {
    if (!fullscreen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false);
    };
    document.addEventListener('keydown', escape);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', escape);
    };
  }, [fullscreen]);
  const update = React.useCallback((id: number, status: TerminalStatus, label: string) => {
    setTabs((current) =>
      current.map((tab) =>
        tab.id === id && (tab.status !== status || tab.label !== label) ? { ...tab, status, label } : tab,
      ),
    );
  }, []);
  const close = (id: number) => {
    const remaining = tabs.filter((tab) => tab.id !== id);
    if (!remaining.length) {
      const fresh = nextId.current++;
      setTabs([{ id: fresh, status: 'disconnected', label: t('Host OS') }]);
      setActive(fresh);
    } else {
      setTabs(remaining);
      if (active === id) setActive(remaining[remaining.length - 1].id);
    }
  };
  return (
    <Panel
      icon={<TerminalIcon />}
      title={t('Terminal')}
      collapsible={inPage && collapsible}
      embedded={!inPage}
      disablePadding
      maximize={maximize}
      keepMounted
      sx={fullscreen ? { position: 'fixed', inset: 0, zIndex: 1400, bgcolor: 'background.paper' } : undefined}
    >
      {fullscreen && (
        // React Admin's content is a stacking context below its app bar.
        <GlobalStyles styles={{ '.RaLayout-content.RaLayout-content': { zIndex: 1400 } }} />
      )}
      {presentation.error ? (
        <Alert severity='error'>
          {t('Unable to load terminal targets: %{error}', { error: presentation.error.message })}
        </Alert>
      ) : null}
      {presentation.isPending && <LinearProgress aria-label={t('Loading terminal targets')} />}
      <Stack direction='row' alignItems='center' sx={{ bgcolor: '#182330', px: 0.5 }}>
        <Box role='tablist' aria-label={t('Terminal sessions')} sx={{ display: 'flex', overflowX: 'auto', flex: 1 }}>
          {tabs.map((tab, index) => {
            const color = getServiceColors(tab.label).backgroundColor;
            return (
              <Box
                key={tab.id}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  borderBottom: 2,
                  borderColor: active === tab.id ? color : 'transparent',
                  bgcolor: active === tab.id ? '#253446' : 'transparent',
                }}
              >
                <Box
                  component='button'
                  role='tab'
                  aria-selected={active === tab.id}
                  aria-controls={`terminal-panel-${tab.id}`}
                  id={`terminal-tab-${tab.id}`}
                  onClick={() => setActive(tab.id)}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    p: 1,
                    border: 0,
                    bgcolor: 'transparent',
                    color,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                    font: 'inherit',
                    fontSize: 13,
                  }}
                >
                  <Box
                    component='span'
                    title={t(tab.status)}
                    aria-label={t(tab.status)}
                    sx={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      bgcolor:
                        tab.status === 'connected' ? '#68d391' : tab.status === 'connecting' ? '#f6c45b' : '#718096',
                    }}
                  />
                  <ServiceBadge name={tab.label} /> · {index + 1}
                </Box>
                <IconButton
                  size='small'
                  aria-label={t('Close terminal %{value}', { value: index + 1 })}
                  onClick={() => close(tab.id)}
                  sx={{ color: '#a8b6c5', mr: 0.5 }}
                >
                  <CloseIcon sx={{ fontSize: 14 }} />
                </IconButton>
              </Box>
            );
          })}
        </Box>
        <Tooltip title={t('Add terminal')}>
          <IconButton
            size='small'
            aria-label={t('Add terminal')}
            sx={{ color: '#a8b6c5' }}
            onClick={() => {
              const id = nextId.current++;
              setTabs((current) => [...current, { id, status: 'disconnected', label: t('Host OS') }]);
              setActive(id);
            }}
          >
            <AddIcon fontSize='small' />
          </IconButton>
        </Tooltip>
      </Stack>
      <Box sx={{ display: 'flex', flex: 1, minHeight: expanded ? 0 : 390 }}>
        {tabs.map((tab) => (
          <Box
            key={tab.id}
            role='tabpanel'
            id={`terminal-panel-${tab.id}`}
            aria-labelledby={`terminal-tab-${tab.id}`}
            hidden={active !== tab.id}
            sx={{ display: active === tab.id ? 'flex' : 'none', flex: 1, minHeight: 0 }}
          >
            <Session
              tab={tab}
              active={active === tab.id}
              expanded={expanded}
              token={token}
              deviceUuid={deviceUuid}
              targets={targets}
              update={update}
            />
          </Box>
        ))}
      </Box>
      <RemoteFileTransfer token={token} deviceUuid={deviceUuid} targets={targets} />
    </Panel>
  );
};
export default BuiltInDeviceConnect;
