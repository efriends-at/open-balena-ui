import { Box, useTheme } from '@mui/material';
import { alpha } from '@mui/material/styles';
import React from 'react';
import { TabbedShowLayout, useRecordContext, type RaRecord } from 'react-admin';
import DeviceConnect from '../../ui/DeviceConnect';
import DeviceLogs from '../../ui/DeviceLogs';
import DeviceServices from '../../ui/DeviceServices';
import ControlsWidget from './controlsWidget';
import UsageWidget from './usageWidget';
import DeviceNetwork from '../../ui/DeviceNetwork';
import { DeviceConfigVars, DeviceEnvVars, DeviceTags } from './variableTabs';
import { DetailTabs, TabCard } from '../../ui/DetailTabs';
import { PAGE_GAP } from '../../ui/layoutSizes';
import { Panel, PanelColumn } from '../../ui/Panel';
import DeviceConnectButton from '../../ui/DeviceConnectButton';
import { OpenInFull } from '@mui/icons-material';
import SummaryWidget from './summaryWidget';
import { deviceTabs } from '../../lib/detailPages';
import environment from '../../lib/reactAppEnv';
import { DeviceLogSelectionProvider } from '../../ui/DeviceLogSelection';
import { PanelMaximizeProvider, usePanelMaximizeState } from '../../ui/PanelMaximize';
import { useDocumentTitle } from '../../ui/DocumentTitle';
import { t } from '../../i18n';

export const deviceName = (record?: RaRecord): string | undefined => record?.['device name'] || record?.uuid;

const DashboardLayout: React.FC = () => {
  const record = useRecordContext();
  const theme = useTheme();
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const { value: maximizeValue, maximized } = usePanelMaximizeState(summaryRef);
  useDocumentTitle(deviceName(record));
  // the two summary columns end flush at the bottom: their last panel takes up the remaining height, unless it is
  // collapsed. A maximized panel fills the window; everything else is hidden, but stays mounted
  const columnSx = {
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
      <PanelMaximizeProvider value={maximizeValue}>
        <DetailTabs>
          <TabbedShowLayout.Tab {...deviceTabs.summary}>
            <Box
              ref={summaryRef}
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: `${PAGE_GAP}px`,
              }}
            >
              <PanelColumn sx={{ ...columnSx, flex: '2 1 600px' }}>
                <ControlsWidget>
                  <SummaryWidget />
                </ControlsWidget>
                <DeviceServices device={record} showLogSelection />
              </PanelColumn>

              <PanelColumn sx={{ ...columnSx, flex: '3 1 550px' }}>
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
                      connectIconTooltip={t('Open Fullscreen View')}
                    />
                    <DeviceConnect />
                  </Panel>
                ) : (
                  <DeviceConnect />
                )}
              </PanelColumn>
            </Box>
          </TabbedShowLayout.Tab>
          <TabbedShowLayout.Tab {...deviceTabs.configVars}>
            <TabCard>
              <DeviceConfigVars />
            </TabCard>
          </TabbedShowLayout.Tab>
          <TabbedShowLayout.Tab {...deviceTabs.envVars}>
            <TabCard>
              <DeviceEnvVars />
            </TabCard>
          </TabbedShowLayout.Tab>
          <TabbedShowLayout.Tab {...deviceTabs.tags}>
            <TabCard>
              <DeviceTags />
            </TabCard>
          </TabbedShowLayout.Tab>
        </DetailTabs>
      </PanelMaximizeProvider>
    </DeviceLogSelectionProvider>
  );
};

export default DashboardLayout;
