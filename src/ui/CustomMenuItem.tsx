import * as React from 'react';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Collapse, List, ListItemIcon, MenuItem, Tooltip, Typography, type SxProps, type Theme } from '@mui/material';
import { MenuItemLink } from 'react-admin';

/** A group of the side menu: its name, and below it, while it is open, its entries. */
const CustomMenuItem: React.FC<
  React.PropsWithChildren<{
    name: string;
    icon: React.ReactElement;
    /** page the group's name leads to; without it, a click only opens and closes the group */
    to?: string;
    isOpen: boolean;
    sidebarIsOpen: boolean;
    onToggle: () => void;
    sx?: SxProps<Theme>;
  }>
> = ({ name, icon, to, isOpen, sidebarIsOpen, onToggle, sx, children }) => {
  const header =
    to !== undefined ? (
      <MenuItemLink to={to} primaryText={name} leftIcon={icon} sx={sx} />
    ) : (
      <MenuItem onClick={onToggle} aria-expanded={isOpen} sx={sx}>
        <ListItemIcon sx={{ '&&&': { minWidth: 40 } }}>{icon}</ListItemIcon>
        <Typography variant='inherit' noWrap sx={{ flexGrow: 1 }}>
          {name}
        </Typography>
        {isOpen ? <ExpandLessIcon fontSize='small' /> : <ExpandMoreIcon fontSize='small' />}
      </MenuItem>
    );
  return (
    <div className={isOpen ? 'menu-group menu-group-open' : 'menu-group'}>
      {sidebarIsOpen || to !== undefined ? (
        header
      ) : (
        <Tooltip title={name} placement='right'>
          {header}
        </Tooltip>
      )}
      <Collapse in={isOpen} timeout='auto' unmountOnExit>
        <List component='div' disablePadding>
          {children}
        </List>
      </Collapse>
    </div>
  );
};

export default CustomMenuItem;
