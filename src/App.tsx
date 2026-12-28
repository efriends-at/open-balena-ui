import SuccessNotifications from './ui/SuccessNotifications';
import { confirmDuringOsUpdate, OsUpdateWarning } from './ui/OsUpdateWarning';
import { CssBaseline } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import AltRouteIcon from '@mui/icons-material/AltRoute';
import AppsIcon from '@mui/icons-material/Apps';
import BusinessIcon from '@mui/icons-material/Business';
import CategoryIcon from '@mui/icons-material/Category';
import DeveloperBoardIcon from '@mui/icons-material/DeveloperBoard';
import DashboardIcon from '@mui/icons-material/Dashboard';
import DevicesIcon from '@mui/icons-material/Devices';
import FactoryIcon from '@mui/icons-material/Factory';
import ImageIcon from '@mui/icons-material/Image';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import KeyIcon from '@mui/icons-material/Key';
import LockIcon from '@mui/icons-material/Lock';
import MemoryIcon from '@mui/icons-material/Memory';
import MiscellaneousServicesIcon from '@mui/icons-material/MiscellaneousServices';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import PeopleIcon from '@mui/icons-material/People';
import SettingsIcon from '@mui/icons-material/Settings';
import StorageIcon from '@mui/icons-material/Storage';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt';
import * as React from 'react';
import { Admin, CustomRoutes, Layout, localStorageStore, Resource, fetchUtils } from 'react-admin';
import { BrowserRouter, Navigate, Route, useParams } from 'react-router-dom';
import type { Options } from 'ra-core';
import openbalenaAuthProvider from './authProvider/openbalenaAuthProvider';
import apiKey from './components/apiKey';
import config from './components/config';
import cpuArchitecture from './components/cpuArchitecture';
import device from './components/device';
import deviceConfigVar from './components/deviceConfigVar';
import deviceEnvVar from './components/deviceEnvVar';
import deviceFamily from './components/deviceFamily';
import deviceManufacturer from './components/deviceManufacturer';
import deviceServiceVar from './components/deviceServiceVar';
import deviceTag from './components/deviceTag';
import deviceType from './components/deviceType';
import deviceTypeAlias from './components/deviceTypeAlias';
import fleet from './components/fleet';
import fleetConfigVar from './components/fleetConfigVar';
import fleetEnvVar from './components/fleetEnvVar';
import fleetTag from './components/fleetTag';
import fleetType from './components/fleetType';
import image from './components/image';
import imageEnvVar from './components/imageEnvVar';
import imageLabel from './components/imageLabel';
import organization from './components/organization';
import permission from './components/permission';
import release from './components/release';
import releaseTag from './components/releaseTag';
import role from './components/role';
import service from './components/service';
import serviceEnvVar from './components/serviceEnvVar';
import serviceLabel from './components/serviceLabel';
import user from './components/user';
import userKey from './components/userKey';
import balenaOs from './components/balenaOs';
import DeviceDashboard, { DeviceByUuid } from './dashboards/device';
import { deviceUrl } from './lib/detailPages';
import { withOsUpdateGuard } from './lib/osUpdateGuard';
import FleetDashboard from './dashboards/fleet';
import ReleaseByVersion from './ui/ReleaseByVersion';
import MainDashboard from './dashboards/main';
import CliLogin from './dashboards/cliLogin';
import openBalenaDataProvider from './dataProvider/openBalenaDataProvider';
import TreeMenu from './ui/TreeMenu';
import { ListTabs } from './ui/ListTabs';
import { ScrollContentToTop } from './ui/ScrollContentToTop';
import { withRouteDialogs } from './ui/RouteDialog';
import versions from './versions';
import { keepViewSettings } from './lib/viewSettings';
import environment from './lib/reactAppEnv';
import ThemeModeProvider, { useThemeMode } from './ui/ThemeModeProvider';
import AppHeader from './ui/AppHeader';
import { LoginPage } from './ui/LoginPage';
import { i18nProvider } from './i18n/reactAdmin';
import { DocumentTitleProvider } from './ui/DocumentTitle';

const httpClient = (url: string, options: Options = {}): ReturnType<typeof fetchUtils.fetchJson> => {
  const headers = new Headers((options.headers as HeadersInit) ?? { Accept: 'application/json' });
  const token = localStorage.getItem('auth');
  headers.set('Authorization', `Bearer ${token ?? ''}`);

  return fetchUtils.fetchJson(url, { ...options, headers });
};

const dataProvider = withOsUpdateGuard(
  openBalenaDataProvider(
    environment.REACT_APP_OPEN_BALENA_API_URL,
    httpClient,
    environment.REACT_APP_OPEN_BALENA_API_VERSION,
    environment.REACT_APP_OPEN_BALENA_ODATA_VERSION,
  ),
  confirmDuringOsUpdate,
);

const store = keepViewSettings(localStorageStore());

const deviceTypeAliasVer = versions.optionalResource('deviceTypeAlias', environment.REACT_APP_OPEN_BALENA_API_VERSION);

// Path URLs (not #/...) so device links follow the balena convention /devices/<uuid>/summary.
// Old #/ links are rewritten to paths in index.tsx before the router starts.
const App: React.FC = () => (
  <BrowserRouter>
    <ThemeModeProvider>
      <OpenBalenaAdmin />
    </ThemeModeProvider>
  </BrowserRouter>
);

const NavigateToDeviceSummary: React.FC = () => {
  const { uuid } = useParams<{ uuid?: string }>();
  return <Navigate to={uuid ? deviceUrl(uuid) : '/device'} replace />;
};

const customRoutes: React.ReactElement[] = [
  <Route key='custom-route-device-summary' path='/devices/:uuid/summary/*' element={<DeviceByUuid />} />,
  <Route key='custom-route-device' path='/devices/:uuid' element={<NavigateToDeviceSummary />} />,
  <Route
    key='custom-route-release-by-version'
    path='/release-by-version/:kind/:deviceTypeId/:version'
    element={<ReleaseByVersion />}
  />,
];

// Without the admin layout; the page checks the login itself (react-admin renders layout-less custom
// routes before its auth check).
const customRoutesWithoutLayout: React.ReactElement[] = [
  <Route key='custom-route-cli-login' path='/login/cli/*' element={<CliLogin />} />,
];

const treeLayout: React.FC<React.ComponentProps<typeof Layout>> = (props) => {
  return (
    <>
      <DocumentTitleProvider>
        <Layout {...props} sidebar={TreeMenu} appBar={AppHeader}>
          <ScrollContentToTop />
          <ListTabs />
          <SuccessNotifications>{props.children}</SuccessNotifications>
          <OsUpdateWarning />
        </Layout>
      </DocumentTitleProvider>
      <CssBaseline />
    </>
  );
};

const OpenBalenaAdmin: React.FC = () => {
  const { theme } = useThemeMode();

  return (
    <Admin
      requireAuth
      title='openBalena'
      disableTelemetry={true}
      dataProvider={dataProvider}
      authProvider={openbalenaAuthProvider}
      dashboard={MainDashboard}
      layout={treeLayout}
      loginPage={LoginPage}
      i18nProvider={i18nProvider}
      theme={theme}
      store={store}
    >
      <CustomRoutes noLayout>{customRoutesWithoutLayout}</CustomRoutes>
      <CustomRoutes>{customRoutes}</CustomRoutes>
      {/* The menu, the tabs above the lists and the breadcrumbs follow these options: lib/navigation */}
      <Resource name='menu-status' icon={MonitorHeartIcon} options={{ label: 'Status', isStartPage: true }} />

      <Resource
        name='menu-fleet'
        icon={AccountTreeIcon}
        options={{ label: 'Fleets', isMenuParent: true, openByDefault: true, menuRoute: 'application' }}
      />
      <Resource
        name='application'
        icon={AppsIcon}
        options={{ label: 'Fleets', menuLabel: 'All Fleets', menuParent: 'menu-fleet' }}
        {...withRouteDialogs(fleet)}
        show={FleetDashboard}
      />
      <Resource
        name='application config variable'
        options={{ label: 'Config Vars', tabOf: 'application' }}
        {...withRouteDialogs(fleetConfigVar)}
      />
      <Resource
        name='application environment variable'
        options={{ label: 'Env Vars', tabOf: 'application' }}
        {...withRouteDialogs(fleetEnvVar)}
      />
      <Resource
        name='application tag'
        options={{ label: 'Tags', tabOf: 'application' }}
        {...withRouteDialogs(fleetTag)}
      />
      <Resource
        name='device'
        icon={DevicesIcon}
        options={{ label: 'Devices', menuLabel: 'All Devices', menuParent: 'menu-fleet' }}
        {...withRouteDialogs(device)}
        show={DeviceDashboard}
      />
      <Resource
        name='device config variable'
        options={{ label: 'Config Vars', tabOf: 'device' }}
        {...withRouteDialogs(deviceConfigVar)}
      />
      <Resource
        name='device environment variable'
        options={{ label: 'Env Vars', tabOf: 'device' }}
        {...withRouteDialogs(deviceEnvVar)}
      />
      <Resource
        name='device service environment variable'
        options={{ label: 'Service Vars', tabOf: 'device' }}
        {...withRouteDialogs(deviceServiceVar)}
      />
      <Resource name='device tag' options={{ label: 'Tags', tabOf: 'device' }} {...withRouteDialogs(deviceTag)} />

      <Resource name='menu-system' icon={DashboardIcon} options={{ label: 'System', isMenuParent: true }} />

      <Resource
        name='menu-access'
        icon={AdminPanelSettingsIcon}
        options={{ label: 'Access', isMenuParent: true, menuParent: 'menu-system' }}
      />
      <Resource
        name='organization'
        icon={BusinessIcon}
        options={{ label: 'Orgs', menuParent: 'menu-access' }}
        {...withRouteDialogs(organization)}
      />
      <Resource
        name='user'
        icon={PeopleIcon}
        options={{ label: 'Users', menuParent: 'menu-access' }}
        {...withRouteDialogs(user)}
      />
      <Resource
        name='role'
        icon={AdminPanelSettingsIcon}
        options={{ label: 'Roles', menuParent: 'menu-access', globalAdminOnly: true }}
        {...withRouteDialogs(role)}
      />
      <Resource
        name='permission'
        icon={LockIcon}
        options={{ label: 'Permissions', menuParent: 'menu-access', globalAdminOnly: true }}
        {...withRouteDialogs(permission)}
      />
      <Resource
        name='api key'
        icon={VpnKeyIcon}
        options={{ label: 'API Keys', menuParent: 'menu-access' }}
        {...withRouteDialogs(apiKey)}
      />
      <Resource
        name='user-has-public key'
        icon={KeyIcon}
        options={{ label: 'SSH Keys', menuParent: 'menu-access' }}
        {...withRouteDialogs(userKey)}
      />

      <Resource
        name='menu-software'
        icon={Inventory2Icon}
        options={{ label: 'Software', isMenuParent: true, menuParent: 'menu-system' }}
      />
      <Resource
        name='release'
        icon={Inventory2Icon}
        options={{ label: 'Releases', menuParent: 'menu-software' }}
        {...withRouteDialogs(release)}
      />
      <Resource name='release tag' options={{ label: 'Tags', tabOf: 'release' }} {...withRouteDialogs(releaseTag)} />
      <Resource
        name='service'
        icon={MiscellaneousServicesIcon}
        options={{ label: 'Services', menuParent: 'menu-software' }}
        {...withRouteDialogs(service)}
      />
      <Resource
        name='service environment variable'
        options={{ label: 'Env Vars', tabOf: 'service' }}
        {...withRouteDialogs(serviceEnvVar)}
      />
      <Resource
        name='service label'
        options={{ label: 'Labels', tabOf: 'service' }}
        {...withRouteDialogs(serviceLabel)}
      />
      <Resource
        name='image'
        icon={ImageIcon}
        options={{ label: 'Images', menuParent: 'menu-software' }}
        {...withRouteDialogs(image)}
      />
      <Resource
        name='image environment variable'
        options={{ label: 'Env Vars', tabOf: 'image' }}
        {...withRouteDialogs(imageEnvVar)}
      />
      <Resource name='image label' options={{ label: 'Labels', tabOf: 'image' }} {...withRouteDialogs(imageLabel)} />
      <Resource
        name='balena-os'
        icon={SystemUpdateAltIcon}
        options={{ label: 'BalenaOS', menuParent: 'menu-software' }}
        {...withRouteDialogs(balenaOs)}
      />

      <Resource
        name='menu-static'
        icon={StorageIcon}
        options={{ label: 'Static Data', isMenuParent: true, menuParent: 'menu-system' }}
      />
      <Resource
        name='device type'
        icon={DeveloperBoardIcon}
        options={{ label: 'Device Types', menuParent: 'menu-static' }}
        {...withRouteDialogs(deviceType)}
      />
      {deviceTypeAliasVer ? (
        <Resource
          name='device type alias'
          icon={AltRouteIcon}
          options={{ label: 'DT Aliases', menuParent: 'menu-static' }}
          {...withRouteDialogs(deviceTypeAlias)}
        />
      ) : (
        <></>
      )}
      <Resource
        name='device family'
        icon={CategoryIcon}
        options={{ label: 'Device Families', menuParent: 'menu-static' }}
        {...withRouteDialogs(deviceFamily)}
      />
      <Resource
        name='device manufacturer'
        icon={FactoryIcon}
        options={{ label: 'Device Mfgs', menuParent: 'menu-static' }}
        {...withRouteDialogs(deviceManufacturer)}
      />
      <Resource
        name='cpu architecture'
        icon={MemoryIcon}
        options={{ label: 'CPU Architectures', menuParent: 'menu-static' }}
        {...withRouteDialogs(cpuArchitecture)}
      />
      <Resource
        name='application type'
        icon={CategoryIcon}
        options={{ label: 'Fleet Types', menuParent: 'menu-static' }}
        {...withRouteDialogs(fleetType)}
      />
      <Resource
        name='config'
        icon={SettingsIcon}
        options={{ label: 'Configs', menuParent: 'menu-static', globalAdminOnly: true }}
        {...withRouteDialogs(config)}
      />

      {/* Reference tables */}
      <Resource name='actor' />
      <Resource name='api key-has-permission' />
      <Resource name='api key-has-role' />
      <Resource name='image install' />
      <Resource name='image-is part of-release' />
      <Resource name='migration' />
      <Resource name='migration lock' />
      <Resource name='model' />
      <Resource name='organization membership' />
      <Resource name='role-has-permission' />
      <Resource name='service install' />
      <Resource name='service instance' />
      <Resource name='user-has-permission' />
      <Resource name='user-has-role' />
    </Admin>
  );
};

export default App;
