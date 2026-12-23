import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseFullscreenIcon from '@mui/icons-material/CloseFullscreen';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import { Box, Card, IconButton, Tooltip, Typography, type SxProps, type Theme } from '@mui/material';
import React from 'react';
import { useStore } from 'react-admin';
import { PAGE_GAP } from './layoutSizes';

export interface PanelCollapse {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export interface PanelMaximize {
  active: boolean;
  toggle: () => void;
  /** of the maximized panel */
  height?: number | string;
}

interface PanelProps {
  /** without a title the panel is only the card around its content */
  title?: string;
  icon?: React.ReactElement;
  /** right after the title, only while open (e.g. a state chip) */
  status?: React.ReactNode;
  /** at the right end of the header, only while open */
  actions?: React.ReactNode;
  /** a click on the header opens and closes the panel (see usePanelOpen) */
  collapsible?: PanelCollapse;
  /** adds the maximize button; a maximized panel is always open */
  maximize?: PanelMaximize;
  /** keep the content mounted while collapsed, for content with a running session */
  keepMounted?: boolean;
  /** content up to the card's edges, e.g. code, logs, tables */
  disablePadding?: boolean;
  /**
   * a header as high as a list's toolbar in a card: its buttons are in the same place as the list's, e.g. when
   * switching between the tabs of a page
   */
  tallHeader?: boolean;
  /** a section inside another card or a dialog: the same header without a card of its own */
  embedded?: boolean;
  sx?: SxProps<Theme>;
  children?: React.ReactNode;
}

/** Whether a collapsible panel is open, remembered in the browser under `name`. */
export const usePanelOpen = (name: string, initial = true): PanelCollapse => {
  const [open, setOpen] = useStore<boolean>(`panel.${name}.open`, initial);
  return { open, setOpen };
};

const headingSx = {
  display: 'flex',
  alignItems: 'center',
  gap: 1,
  flex: 1,
  minWidth: 0,
  minHeight: 44,
  boxSizing: 'border-box',
} as const;

/** Panels one below the other, with the app's space between them. */
export const PanelColumn: React.FC<{ sx?: SxProps<Theme>; children?: React.ReactNode }> = ({ sx, children }) => (
  <Box
    sx={[
      { display: 'flex', flexDirection: 'column', gap: `${PAGE_GAP}px`, minWidth: 0 },
      ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
    ]}
  >
    {children}
  </Box>
);

/** The app's panel: a card with an optional header (icon, title, actions, collapse, maximize). */
export const Panel: React.FC<PanelProps> = ({
  title,
  icon,
  status,
  actions,
  collapsible,
  maximize,
  keepMounted = false,
  disablePadding = false,
  tallHeader = false,
  embedded = false,
  sx,
  children,
}) => {
  const maximized = !!maximize?.active;
  const open = !collapsible || collapsible.open || maximized;
  const heading = (
    <>
      {collapsible && (open ? <ExpandMoreIcon fontSize='small' /> : <ChevronRightIcon fontSize='small' />)}
      {icon && (
        <Box component='span' sx={{ 'display': 'inline-flex', 'color': 'text.secondary', '& svg': { fontSize: 20 } }}>
          {icon}
        </Box>
      )}
      <Typography component={collapsible ? 'span' : 'h2'} variant='h6' noWrap sx={{ fontSize: 16 }}>
        {title}
      </Typography>
      {open && status}
    </>
  );
  const toggle = () => {
    if (maximized) maximize?.toggle();
    collapsible?.setOpen(!open);
  };
  const maximizeLabel = `${maximized ? 'Restore' : 'Maximize'} ${title ?? 'panel'}`;

  return (
    <Box
      component={embedded ? 'div' : Card}
      data-panel-open={open}
      data-panel-maximized={maximized}
      sx={[
        { display: 'flex', flexDirection: 'column', minWidth: 0, ...(maximized ? { height: maximize?.height } : {}) },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      {title && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            flexShrink: 0,
            ...(embedded && !maximized ? {} : { px: 2, borderBottom: open ? 1 : 0, borderColor: 'divider' }),
            // 16px above and below a 32px button, and the border
            ...(tallHeader ? { minHeight: 65 } : {}),
          }}
        >
          {collapsible ? (
            <Box
              component='button'
              type='button'
              onClick={toggle}
              aria-expanded={open}
              sx={{
                'all': 'unset',
                ...headingSx,
                'cursor': 'pointer',
                '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
              }}
            >
              {heading}
            </Box>
          ) : (
            <Box sx={headingSx}>{heading}</Box>
          )}
          {open && (actions || maximize) && (
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
              {actions}
              {maximize && (
                <Tooltip title={maximizeLabel}>
                  <IconButton size='small' aria-label={maximizeLabel} onClick={maximize.toggle}>
                    {maximized ? <CloseFullscreenIcon fontSize='small' /> : <OpenInFullIcon fontSize='small' />}
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          )}
        </Box>
      )}
      {(open || keepMounted) && (
        <Box
          sx={{
            display: open ? 'flex' : 'none',
            flexDirection: 'column',
            flex: 1,
            minWidth: 0,
            ...(maximized ? { minHeight: 0 } : {}),
            ...(embedded || disablePadding ? {} : { p: 2 }),
          }}
        >
          {children}
        </Box>
      )}
    </Box>
  );
};
