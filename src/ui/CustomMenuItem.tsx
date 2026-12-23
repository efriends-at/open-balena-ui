import * as React from 'react';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Collapse, List, ListItemIcon, MenuItem, Tooltip, Typography, type SxProps, type Theme } from '@mui/material';

/** A group of the side menu: its name, which opens and closes it, and below it its entries. */
const CustomMenuItem: React.FC<
  React.PropsWithChildren<{
    name: string;
    icon: React.ReactElement;
    isOpen: boolean;
    sidebarIsOpen: boolean;
    onToggle: () => void;
    sx?: SxProps<Theme>;
  }>
> = ({ name, icon, isOpen, sidebarIsOpen, onToggle, sx, children }) => (
  <div className={isOpen ? 'menu-group menu-group-open' : 'menu-group'}>
    <Tooltip title={sidebarIsOpen ? '' : name} placement='right'>
      <MenuItem onClick={onToggle} aria-expanded={isOpen} sx={sx}>
        <ListItemIcon sx={{ '&&&': { minWidth: 40 } }}>{icon}</ListItemIcon>
        <Typography variant='inherit' noWrap sx={{ flexGrow: 1 }}>
          {name}
        </Typography>
        {isOpen ? <ExpandLessIcon fontSize='small' /> : <ExpandMoreIcon fontSize='small' />}
      </MenuItem>
    </Tooltip>
    <Collapse in={isOpen} timeout='auto' unmountOnExit>
      <List component='div' disablePadding>
        {children}
      </List>
    </Collapse>
  </div>
);

export default CustomMenuItem;
