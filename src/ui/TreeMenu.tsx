/** The side menu: groups of lists, nested as the resources' options say (lib/navigation). */
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenIcon from '@mui/icons-material/MenuOpen';
import { Backdrop, IconButton, Tooltip, useMediaQuery, type Theme } from '@mui/material';
import { styled } from '@mui/material/styles';
import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { MenuItemLink, useResourceDefinitions, useSidebarState } from 'react-admin';
import CustomMenuItem from './CustomMenuItem';
import { APP_BAR_HEIGHT, MENU_BUTTON_SPACE, MENU_WIDTH } from './layoutSizes';
import logo from '../logo.svg';
import packageMetadata from '../../package.json';
import environment from '../lib/reactAppEnv';
import { detailPageOf } from '../lib/detailPages';
import { parseAdminRoute } from '../lib/documentTitle';
import { type Definitions, listUrl, menuGroupsOf } from '../lib/navigation';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';
import { t } from '../i18n';

const StyledMenu = styled('div')(({ theme }) => {
  const isDark = theme.palette.mode === 'dark';
  const backgroundColor = isDark ? theme.palette.background.paper : theme.palette.text.primary;
  const primaryText = isDark ? theme.palette.text.primary : '#ffffff';
  const mutedText = isDark ? theme.palette.text.secondary : 'rgba(255,255,255,0.7)';
  const hoverColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)';
  const activeColor = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.16)';
  // An expanded group (parent and its children) sits on one slightly lighter block.
  const groupColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.07)';

  return {
    'background': backgroundColor,
    'position': 'fixed',
    'display': 'flex',
    'flexDirection': 'column',
    'left': 0,
    'top': 0,
    'bottom': 0,
    'width': MENU_WIDTH,
    'zIndex': 1101,

    // hidden, only the button and the logo stay, on the top bar
    '&.menu-hidden': {
      background: 'none',
      bottom: 'auto',
      [theme.breakpoints.down('md')]: { width: MENU_BUTTON_SPACE },
    },

    '& .menu-logo': {
      'display': 'flex',
      'alignItems': 'center',
      'flexShrink': 0,
      'height': APP_BAR_HEIGHT,
      'gap': 4,
      'padding': '0 12px 0 8px',
      'color': '#ffffff',

      // the file has no size of its own, and WebKit (iOS) then draws it wider than the menu
      '& img': {
        flex: 1,
        minWidth: 0,
        width: '100%',
        height: 'auto',
        // phones and small tablets need the room for the page's trail
        [theme.breakpoints.down('md')]: { display: 'none' },
      },
    },

    'li, a': {
      'color': primaryText,
      'paddingTop': '12px',
      'paddingBottom': '12px',

      '&.RaMenuItemLink-active': {
        color: primaryText,
      },

      // the open page's entry; also for pages with an address of their own (a device, a tab's list)
      '&.menu-entry-active': {
        'fontWeight': 'bold',
        'background': `${activeColor} !important`,

        '.MuiListItemIcon-root': {
          color: primaryText,
        },
      },

      '&:hover': {
        background: hoverColor,
      },
    },

    '.MuiListItemIcon-root': {
      color: mutedText,
    },

    '& .menu-group': {
      transition: 'background-color 150ms ease',
    },

    '& .menu-group-open': {
      background: groupColor,
    },

    '& .menu-entries': {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      flex: 1,
      minHeight: 0,
      overflowY: 'auto',
    },

    '& .menu-environment': {
      color: mutedText,
      borderTop: `1px solid ${hoverColor}`,
      padding: '10px 12px 12px',
      fontSize: '0.75rem',
      lineHeight: 1.5,
      flexShrink: 0,
    },
  };
});

/** The entry the open page belongs to; undefined on the start page and on pages outside the menu. */
const activeEntry = (pathname: string, definitions: Definitions): string | undefined => {
  const page = detailPageOf(pathname);
  // a release's page is part of its fleet's (see Breadcrumbs)
  if (page) return page.resource === 'release' ? 'application' : page.resource;
  const route = parseAdminRoute(pathname, Object.keys(definitions));
  return route.kind === 'resource' ? (definitions[route.resource].options?.tabOf ?? route.resource) : undefined;
};

const TreeMenu: React.FC = () => {
  const [sidebarIsOpen, setSidebarIsOpen] = useSidebarState();
  const isPhone = useMediaQuery<Theme>((theme) => theme.breakpoints.down('sm'));
  const { context: accessContext, error: accessError, isPending: accessPending } = useAdminAccessContext();
  const authMode = accessPending
    ? t('Loading…')
    : accessError
      ? t('Unavailable')
      : accessContext?.enforcementEnabled
        ? 'RBAC'
        : 'Legacy';
  const { pathname } = useLocation();
  const definitions: Definitions = useResourceDefinitions();
  const isStartPage = pathname === '/';
  const active = activeEntry(pathname, definitions);
  const pageGroups = (
    active
      ? menuGroupsOf(definitions, active)
      : Object.keys(definitions).filter((name) => definitions[name].options?.openByDefault)
  ).join('\n');

  // One group is open at a time, with the groups around it: the one picked last, or else the one
  // holding the current page. Navigating into a group opens it.
  const [openGroups, setOpenGroups] = React.useState<string[]>([]);
  React.useEffect(() => {
    setOpenGroups(pageGroups ? pageGroups.split('\n') : []);
  }, [pathname, pageGroups]);
  const toggle = (group: string) =>
    setOpenGroups((open) => {
      const around = menuGroupsOf(definitions, group);
      return open.includes(group) ? around : [...around, group];
    });

  const mayUse = accessContext != null && (!accessContext.enforcementEnabled || accessContext.globalAdmin);
  const entriesOf = (group: string | undefined) =>
    Object.values(definitions).filter(
      ({ hasList, options }) =>
        options?.menuParent === group &&
        (options?.isStartPage || options?.isMenuParent || (hasList && !options?.tabOf)) &&
        (!options?.globalAdminOnly || mayUse),
    );
  const indent = (level: number) => ({ pl: 2 + 1.5 * level });

  const entry = (
    { name, icon: Icon, options }: Pick<Definitions[string], 'name' | 'icon' | 'options'>,
    to: string,
    isActive: boolean,
    level: number,
  ) => (
    <MenuItemLink
      key={name}
      className={isActive ? 'menu-entry-active' : undefined}
      to={to}
      primaryText={t(options?.menuLabel ?? options?.label ?? name)}
      leftIcon={Icon ? <Icon /> : undefined}
      // hides the menu on a phone only, where it covers the page; react-admin does so on tablets too
      onClick={() => setSidebarIsOpen(!isPhone)}
      sx={indent(level)}
    />
  );

  const renderEntries = (group: string | undefined, level: number): React.ReactNode =>
    entriesOf(group).map((definition) => {
      const { name, icon: Icon, options } = definition;
      if (options?.isStartPage) return entry(definition, '/', isStartPage, level);
      if (!options?.isMenuParent) return entry(definition, listUrl(name), name === active, level);
      return (
        <CustomMenuItem
          key={name}
          name={t(options.label ?? name)}
          icon={Icon ? <Icon /> : <></>}
          isOpen={openGroups.includes(name)}
          onToggle={() => toggle(name)}
          sx={indent(level)}
        >
          {renderEntries(name, level + 1)}
        </CustomMenuItem>
      );
    });

  const toggleSidebar = () => setSidebarIsOpen(!sidebarIsOpen);
  const toggleLabel = sidebarIsOpen ? t('Hide the menu') : t('Show the menu');

  return (
    <>
      {/* on a phone the menu lies over the page */}
      <Backdrop open={isPhone && sidebarIsOpen} onClick={toggleSidebar} sx={{ zIndex: 'appBar' }} />
      <StyledMenu className={sidebarIsOpen ? undefined : 'menu-hidden'}>
        <div className='menu-logo'>
          <Tooltip title={toggleLabel} enterDelay={300}>
            <IconButton color='inherit' onClick={toggleSidebar} aria-label={toggleLabel} aria-expanded={sidebarIsOpen}>
              {sidebarIsOpen ? <MenuOpenIcon fontSize='inherit' /> : <MenuIcon fontSize='inherit' />}
            </IconButton>
          </Tooltip>
          <img src={logo} alt='Open Balena' />
        </div>

        {sidebarIsOpen ? (
          <>
            <div className='menu-entries'>{renderEntries(undefined, 0)}</div>
            <div className='menu-environment' aria-label={t('System version information')}>
              <div>ob-ui: {environment.REACT_APP_OPEN_BALENA_UI_VERSION ?? packageMetadata.version}</div>
              <div>ob-api: {environment.REACT_APP_OPEN_BALENA_API_VERSION ?? t('Unavailable')}</div>
              <div>{t('auth mode: %{mode}', { mode: authMode })}</div>
            </div>
          </>
        ) : null}
      </StyledMenu>
    </>
  );
};

export default TreeMenu;
