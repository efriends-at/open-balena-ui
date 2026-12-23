import * as React from 'react';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import { Box, Button, Popover, Tooltip } from '@mui/material';
import { t } from '../i18n';

/**
 * The "Actions" dropdown of lists and of the device page. Its entries are buttons (ActionMenuItem,
 * or any toolbar button such as react-admin's Create/Export) and all look the same in here.
 *
 * The content stays mounted while closed: buttons like "Create" own the dialog they open, which must
 * survive the menu closing. A Popover with plain buttons rather than a MUI Menu, because MenuList's
 * type-ahead would catch keystrokes typed into those dialogs.
 */
export const ActionMenu: React.FC<React.PropsWithChildren<{ disabled?: boolean }>> = ({ disabled, children }) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  return (
    <>
      <Button
        size='small'
        disabled={disabled}
        endIcon={<ArrowDropDownIcon />}
        aria-haspopup='true'
        aria-expanded={Boolean(anchor)}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {t('Actions')}
      </Button>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={close}
        keepMounted
        disableRestoreFocus
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box
          // A click on any action closes the menu. Capture phase: buttons like "Create" stop the
          // click's propagation (so that it does not reach datagrid rows), a bubbling handler here
          // would never see it. Clicks inside their dialogs pass here too; the menu is closed then.
          onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest('button, a, [role="menuitem"]')) close();
          }}
          sx={{
            'display': 'flex',
            'flexDirection': 'column',
            'alignItems': 'stretch',
            'py': 0.5,
            'minWidth': 200,
            // the lists' own actions come wrapped in a TopToolbar: flatten it into this column
            '& .MuiToolbar-root': { display: 'contents' },
            // every entry looks the same, whatever variant (contained, outlined, ...) the button has
            // when it stands in a toolbar; the gap between icon and label comes from the theme
            '& .MuiButton-root': {
              'width': '100%',
              'justifyContent': 'flex-start',
              'borderRadius': 0,
              'border': 'none',
              'boxShadow': 'none',
              'background': 'none',
              'color': 'text.primary',
              'height': 32,
              'm': 0,
              'px': 2,
              'py': 0.75,
              'whiteSpace': 'nowrap',
              '&:hover': { background: 'none', backgroundColor: 'action.hover', boxShadow: 'none' },
              // actions that delete something
              '&.MuiButton-colorError': { color: 'error.main' },
              '&.Mui-disabled': { color: 'text.disabled', background: 'none', border: 'none' },
              '& .MuiButton-icon': { color: 'inherit' },
            },
          }}
        >
          {children}
        </Box>
      </Popover>
    </>
  );
};

/** One action: an icon and a label. */
export const ActionMenuItem: React.FC<{
  label: string;
  icon: React.ReactElement;
  /** deletes something */
  danger?: boolean;
  disabled?: boolean;
  /** why it is disabled */
  reason?: string;
  onClick: () => void;
}> = ({ label, icon, danger, disabled, reason, onClick }) => (
  <Tooltip title={disabled ? (reason ?? '') : ''}>
    {/* a disabled button has no mouse events: the tooltip needs an element around it */}
    <Box component='span' sx={{ display: 'block' }}>
      <Button
        size='small'
        variant='outlined'
        color={danger ? 'error' : 'primary'}
        startIcon={icon}
        disabled={disabled}
        onClick={onClick}
      >
        {label}
      </Button>
    </Box>
  </Tooltip>
);

export default ActionMenu;
