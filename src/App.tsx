import SuccessNotifications from './ui/SuccessNotifications';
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
import LabelOutlinedIcon from '@mui/icons-material/LabelOutlined';
import LocalOfferIcon from '@mui/icons-material/LocalOffer';
import LockIcon from '@mui/icons-material/Lock';
import MemoryIcon from '@mui/icons-material/Memory';
import MiscellaneousServicesIcon from '@mui/icons-material/MiscellaneousServices';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import PeopleIcon from '@mui/icons-material/People';
import PublicIcon from '@mui/icons-material/Public';
import SettingsIcon from '@mui/icons-material/Settings';
import StorageIcon from '@mui/icons-material/Storage';
import TuneIcon from '@mui/icons-material/Tune';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt';
import * as React from 'react';
import { Admin, CustomRoutes, Layout, Resource, fetchUtils } from 'react-admin';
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
import DeviceDashboard, { DeviceByUuid, deviceUrl } from './dashboards/device';
import FleetDashboard from './dashboards/fleet';
import ReleaseByVersion from './ui/ReleaseByVersion';
import MainDashboard from './dashboards/main';
import CliLogin from './dashboards/cliLogin';
import openBalenaDataProvider from './dataProvider/openBalenaDataProvider';
import TreeMenu from './ui/TreeMenu';
import { ScrollContentToTop } from './ui/ScrollContentToTop';
import { withRouteDialogs } from './ui/RouteDialog';
import versions from './versions';
import environment from './lib/reactAppEnv';
import ThemeModeProvider, { useThemeMode } from './ui/ThemeModeProvider';
import AppHeader from './ui/AppHeader';
import { DocumentTitleProvider } from './ui/DocumentTitle';

const httpClient = (url: string, options: Options = {}): ReturnType<typeof fetchUtils.fetchJson> => {
  const headers = new Headers((options.headers as HeadersInit) ?? { Accept: 'application/json' });
  const token = localStorage.getItem('auth');
  headers.set('Authorization', `Bearer ${token ?? ''}`);

  return fetchUtils.fetchJson(url, { ...options, headers });
};

const dataProvider = openBalenaDataProvider(
  environment.REACT_APP_OPEN_BALENA_API_URL,
  httpClient,
  environment.REACT_APP_OPEN_BALENA_API_VERSION,
  environment.REACT_APP_OPEN_BALENA_ODATA_VERSION,
);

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
          <SuccessNotifications>{props.children}</SuccessNotifications>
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
      theme={theme}
    >
      <CustomRoutes noLayout>{customRoutesWithoutLayout}</CustomRoutes>
      <CustomRoutes>{customRoutes}</CustomRoutes>
      {/* the group of the start page, which is its first entry */}
      <Resource
        name='menu-system'
        icon={DashboardIcon}
        options={{
          label: 'System',
          isMenuParent: true,
          menuRoute: '',
          startPage: { name: 'status', icon: MonitorHeartIcon, options: { label: 'Status' } },
        }}
      />
      <Resource
        name='organization'
        icon={BusinessIcon}
        options={{ label: 'Orgs', menuParent: 'menu-system' }}
        {...withRouteDialogs(organization)}
      />
      <Resource
        name='user'
        icon={PeopleIcon}
        options={{ label: 'Users', menuParent: 'menu-system' }}
        {...withRouteDialogs(user)}
      />
      <Resource
        name='api key'
        icon={VpnKeyIcon}
        options={{ label: 'API Keys', menuParent: 'menu-system' }}
        {...withRouteDialogs(apiKey)}
      />
      <Resource
        name='user-has-public key'
        icon={KeyIcon}
        options={{ label: 'SSH Keys', menuParent: 'menu-system' }}
        {...withRouteDialogs(userKey)}
      />

      <Resource
        name='menu-fleet'
        icon={AccountTreeIcon}
        options={{ label: 'Fleets', isMenuParent: true, menuRoute: 'application' }}
      />
      <Resource
        name='application'
        icon={AppsIcon}
        options={{ label: 'Fleets', menuParent: 'menu-fleet' }}
        {...withRouteDialogs(fleet)}
        show={FleetDashboard}
      />
      <Resource
        name='application config variable'
        icon={TuneIcon}
        options={{ label: 'Config Vars', menuParent: 'menu-fleet' }}
        {...withRouteDialogs(fleetConfigVar)}
      />
      <Resource
        name='application environment variable'
        icon={PublicIcon}
        options={{ label: 'Environment Vars', menuParent: 'menu-fleet' }}
        {...withRouteDialogs(fleetEnvVar)}
      />
      <Resource
        name='application tag'
        icon={LocalOfferIcon}
        options={{ label: 'Tags', menuParent: 'menu-fleet' }}
        {...withRouteDialogs(fleetTag)}
      />

      <Resource
        name='menu-device'
        icon={DevicesIcon}
        options={{ label: 'Devices', isMenuParent: true, menuRoute: 'device' }}
      />
      <Resource
        name='device'
        icon={DevicesIcon}
        options={{ label: 'Devices', menuParent: 'menu-device' }}
        {...withRouteDialogs(device)}
        show={DeviceDashboard}
      />
      <Resource
        name='device config variable'
        icon={TuneIcon}
        options={{ label: 'Config Vars', menuParent: 'menu-device' }}
        {...withRouteDialogs(deviceConfigVar)}
      />
      <Resource
        name='device environment variable'
        icon={PublicIcon}
        options={{ label: 'Environment Vars', menuParent: 'menu-device' }}
        {...withRouteDialogs(deviceEnvVar)}
      />
      <Resource
        name='device service environment variable'
        icon={MiscellaneousServicesIcon}
        options={{ label: 'Service Vars', menuParent: 'menu-device' }}
        {...withRouteDialogs(deviceServiceVar)}
      />
      <Resource
        name='device tag'
        icon={LocalOfferIcon}
        options={{ label: 'Tags', menuParent: 'menu-device' }}
        {...withRouteDialogs(deviceTag)}
      />

      <Resource
        name='menu-image'
        icon={ImageIcon}
        options={{ label: 'Images', isMenuParent: true, menuRoute: 'image' }}
      />
      <Resource
        name='image'
        icon={ImageIcon}
        options={{ label: 'Images', menuParent: 'menu-image' }}
        {...withRouteDialogs(image)}
      />
      <Resource
        name='image environment variable'
        icon={PublicIcon}
        options={{ label: 'Environment Vars', menuParent: 'menu-image' }}
        {...withRouteDialogs(imageEnvVar)}
      />
      <Resource
        name='image label'
        icon={LabelOutlinedIcon}
        options={{ label: 'Labels', menuParent: 'menu-image' }}
        {...withRouteDialogs(imageLabel)}
      />

      <Resource
        name='menu-release'
        icon={Inventory2Icon}
        options={{ label: 'Releases', isMenuParent: true, menuRoute: 'release' }}
      />
      <Resource
        name='release'
        icon={Inventory2Icon}
        options={{ label: 'Releases', menuParent: 'menu-release' }}
        {...withRouteDialogs(release)}
      />
      <Resource
        name='release tag'
        icon={LocalOfferIcon}
        options={{ label: 'Tags', menuParent: 'menu-release' }}
        {...withRouteDialogs(releaseTag)}
      />

      <Resource
        name='menu-service'
        icon={MiscellaneousServicesIcon}
        options={{ label: 'Services', isMenuParent: true, menuRoute: 'service' }}
      />
      <Resource
        name='service'
        icon={MiscellaneousServicesIcon}
        options={{ label: 'Services', menuParent: 'menu-service' }}
        {...withRouteDialogs(service)}
      />
      <Resource
        name='service environment variable'
        icon={PublicIcon}
        options={{ label: 'Environment Vars', menuParent: 'menu-service' }}
        {...withRouteDialogs(serviceEnvVar)}
      />
      <Resource
        name='service label'
        icon={LabelOutlinedIcon}
        options={{ label: 'Labels', menuParent: 'menu-service' }}
        {...withRouteDialogs(serviceLabel)}
      />
      <Resource
        name='balena-os'
        icon={SystemUpdateAltIcon}
        options={{ label: 'BalenaOS', menuParent: 'menu-service' }}
        {...withRouteDialogs(balenaOs)}
      />

      <Resource name='menu-static' icon={StorageIcon} options={{ label: 'Static Data', isMenuParent: true }} />
      <Resource
        name='config'
        icon={SettingsIcon}
        options={{ label: 'Configs', menuParent: 'menu-static', globalAdminOnly: true }}
        {...withRouteDialogs(config)}
      />
      <Resource
        name='cpu architecture'
        icon={MemoryIcon}
        options={{ label: 'CPU Architectures', menuParent: 'menu-static' }}
        {...withRouteDialogs(cpuArchitecture)}
      />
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
        name='application type'
        icon={CategoryIcon}
        options={{ label: 'Fleet Types', menuParent: 'menu-static' }}
        {...withRouteDialogs(fleetType)}
      />
      <Resource
        name='permission'
        icon={LockIcon}
        options={{ label: 'Permissions', menuParent: 'menu-static', globalAdminOnly: true }}
        {...withRouteDialogs(permission)}
      />
      <Resource
        name='role'
        icon={AdminPanelSettingsIcon}
        options={{ label: 'Roles', menuParent: 'menu-static', globalAdminOnly: true }}
        {...withRouteDialogs(role)}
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
