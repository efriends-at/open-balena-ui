import * as React from 'react';
import { Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useNavigate, useLocation } from 'react-router-dom';
import { useCreatePath, useResourceContext, useResourceDefinitions } from 'react-admin';
import { resourceTitle } from '../lib/documentTitle';

// Every resource's create and edit page opens as a popup over the resource's list instead of a page
// of its own. The URL stays the same (/fleet/create, /fleet/3), so every existing link, button and
// redirect keeps working: leaving the route (saving with redirect 'list', the origin in returnTo)
// closes the popup, X / Escape / a click outside go back to where it was opened from.

type PageComponent = React.ComponentType<any>;

export interface ResourceViews {
  list?: PageComponent;
  create?: PageComponent;
  edit?: PageComponent;
  show?: PageComponent;
  [key: string]: unknown;
}

const useClose = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const createPath = useCreatePath();
  const resource = useResourceContext() ?? '';
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo;
  return React.useCallback(() => {
    if (returnTo) navigate(returnTo);
    // opened from another page of the app: back to it (keeps its filters, scroll position, tab)
    else if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
    else navigate(createPath({ resource, type: 'list' }));
  }, [navigate, returnTo, createPath, resource]);
};

const routeDialog = (Page: PageComponent, Background: PageComponent | undefined, mode: 'create' | 'edit') => {
  const RouteDialogPage: React.FC = (props) => {
    const close = useClose();
    const resource = useResourceContext() ?? '';
    const definitions = useResourceDefinitions();
    const definition = definitions[resource];
    const parent = definition?.options?.menuParent ? definitions[definition.options.menuParent] : undefined;
    const label = resourceTitle(definition?.options?.label ?? resource, parent?.options?.label);
    return (
      <>
        {Background ? <Background /> : null}
        <Dialog
          open
          onClose={close}
          maxWidth='md'
          fullWidth
          scroll='paper'
          className='route-dialog'
          // the page underneath keeps its scroll bar (see MuiMenu / MuiPopover in customTheme)
          disableScrollLock
        >
          <DialogTitle sx={{ display: 'flex', alignItems: 'center', pr: 1 }}>
            <span style={{ flex: 1 }}>
              {mode === 'create' ? 'Create' : 'Edit'} · {label}
            </span>
            <IconButton aria-label='close' onClick={close}>
              <CloseIcon />
            </IconButton>
          </DialogTitle>
          <DialogContent sx={{ p: 0 }}>
            <Page {...props} />
          </DialogContent>
        </Dialog>
      </>
    );
  };
  RouteDialogPage.displayName = `RouteDialog(${Page.displayName ?? Page.name ?? mode})`;
  return RouteDialogPage;
};

// one wrapped set per resource: new component types on every render would remount the pages
const wrapped = new WeakMap<object, ResourceViews>();

/** The resource's views with create and edit shown as popups over its list. */
export const withRouteDialogs = <T extends ResourceViews>(views: T): T => {
  let result = wrapped.get(views);
  if (!result) {
    result = {
      ...views,
      ...(views.create ? { create: routeDialog(views.create, views.list, 'create') } : {}),
      ...(views.edit ? { edit: routeDialog(views.edit, views.list, 'edit') } : {}),
    };
    wrapped.set(views, result);
  }
  return result as T;
};
