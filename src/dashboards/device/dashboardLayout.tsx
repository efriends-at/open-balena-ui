import { Box, useTheme } from '@mui/material';
import { alpha } from '@mui/material/styles';
import React from 'react';
import { TabbedShowLayout, Title, useRecordContext } from 'react-admin';
import DeviceConnect from '../../ui/DeviceConnect';
import DeviceLogs from '../../ui/DeviceLogs';
import DeviceServices from '../../ui/DeviceServices';
import ControlsWidget from './controlsWidget';
import UsageWidget from './usageWidget';
import DeviceNetwork from '../../ui/DeviceNetwork';
import { DeviceConfigVarsOfDevice } from '../../components/deviceConfigVar';
import { DeviceEnvVarsOfDevice } from '../../components/deviceEnvVar';
import { DeviceServiceVarsOfDevice } from '../../components/deviceServiceVar';
import { DeviceTagsOfDevice } from '../../components/deviceTag';
import { Panel } from '../../ui/Panel';
import DeviceConnectButton from '../../ui/DeviceConnectButton';
import { OpenInFull } from '@mui/icons-material';
import SummaryWidget from './summaryWidget';
import environment from '../../lib/reactAppEnv';
import { DeviceLogSelectionProvider } from '../../ui/DeviceLogSelection';
import { DeviceViewMaximizeProvider, useDeviceViewMaximizeState } from '../../ui/DeviceViewMaximize';
import { useDocumentTitle } from '../../ui/DocumentTitle';

// full-width card for the content of a non-summary tab
const TabCard: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Panel sx={{ margin: '7.5px' }}>{children}</Panel>
);

const DashboardLayout: React.FC = () => {
  const record = useRecordContext();
  const theme = useTheme();
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const { value: maximizeValue, maximized } = useDeviceViewMaximizeState(summaryRef);
  useDocumentTitle((record?.['device name'] as string | undefined) || (record?.uuid as string | undefined));
  // the two summary columns end flush at the bottom: their last panel takes up the remaining height, unless it is
  // collapsed. A maximized panel fills the window; everything else is hidden, but stays mounted
  const columnSx = {
    'margin': '7.5px',
    'minWidth': 0,
    'display': 'flex',
    'flexDirection': 'column',
    'gap': '15px',
    '& > [data-panel-open="true"]:last-child': { flexGrow: 1 },
    ...(maximized && {
      '&&:not(:has(> [data-panel-maximized="true"])), && > :not([data-panel-maximized="true"])': { display: 'none' },
    }),
  } as const;

  if (!record) {
    return null;
  }

  return (
    <DeviceLogSelectionProvider key={record.id} deviceId={record.id}>
      <DeviceViewMaximizeProvider value={maximizeValue}>
        <Title title='/' />
        {/* Tabs for the whole device view (routed like before: .../show, .../show/1, ...). Summary is
          the full dashboard; the other tabs show only their list, full width. */}
        <TabbedShowLayout
          sx={{
            'p': 0,
            '& > .MuiTabs-root, & .RaTabbedShowLayout-tabs': {
              mx: '7.5px',
              px: '15px',
              backgroundColor: 'background.paper',
              borderRadius: '4px',
              boxShadow: 1,
            },
            '& .RaTabbedShowLayout-content': { p: 0 },
          }}
        >
          <TabbedShowLayout.Tab label='Summary'>
            <Box
              ref={summaryRef}
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
              }}
            >
              <Box sx={{ ...columnSx, flex: '2 1 600px' }}>
                <Panel>
                  <ControlsWidget />
                  <SummaryWidget />
                </Panel>

                <Panel>
                  <DeviceServices device={record} showLogSelection />
                </Panel>
              </Box>

              <Box sx={{ ...columnSx, flex: '3 1 550px' }}>
                <Panel>
                  <UsageWidget />
                </Panel>
                <DeviceNetwork />
                <DeviceLogs />
                {environment.REACT_APP_OPEN_BALENA_REMOTE_URL ? (
                  <Panel disablePadding sx={{ position: 'relative' }}>
                    <DeviceConnectButton
                      size='small'
                      sx={{
                        'width': 32,
                        'height': 32,
                        'minWidth': 32,
                        'padding': 0,
                        'display': 'inline-flex',
                        'alignItems': 'center',
                        'justifyContent': 'center',
                        'gap': 0,
                        'borderRadius': '6px',
                        'position': 'absolute',
                        'top': 10,
                        'right': 15,
                        'color':
                          theme.palette.mode === 'dark'
                            ? alpha(theme.palette.common.white, 0.9)
                            : theme.palette.text.secondary,
                        'backgroundColor':
                          theme.palette.mode === 'dark'
                            ? alpha(theme.palette.common.white, 0.14)
                            : theme.palette.background.paper,
                        'border': 'none',
                        'boxShadow': 'none',
                        '&:hover': {
                          backgroundColor:
                            theme.palette.mode === 'dark'
                              ? alpha(theme.palette.common.white, 0.22)
                              : alpha(theme.palette.background.paper, 0.9),
                          boxShadow: 'none',
                        },
                      }}
                      connectIcon={<OpenInFull fontSize='small' />}
                      connectIconTooltip='Open Fullscreen View'
                    />
                    <DeviceConnect />
                  </Panel>
                ) : (
                  <DeviceConnect />
                )}
              </Box>
            </Box>
          </TabbedShowLayout.Tab>
          <TabbedShowLayout.Tab label='Config Vars'>
            <TabCard>
              <DeviceConfigVarsOfDevice />
            </TabCard>
          </TabbedShowLayout.Tab>
          <TabbedShowLayout.Tab label='Env Vars'>
            <TabCard>
              <DeviceEnvVarsOfDevice />
            </TabCard>
          </TabbedShowLayout.Tab>
          <TabbedShowLayout.Tab label='Service Vars'>
            <TabCard>
              <DeviceServiceVarsOfDevice />
            </TabCard>
          </TabbedShowLayout.Tab>
          <TabbedShowLayout.Tab label='Tags'>
            <TabCard>
              <DeviceTagsOfDevice />
            </TabCard>
          </TabbedShowLayout.Tab>
        </TabbedShowLayout>
      </DeviceViewMaximizeProvider>
    </DeviceLogSelectionProvider>
  );
};

export default DashboardLayout;
