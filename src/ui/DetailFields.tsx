import { Box, styled } from '@mui/material';
import React from 'react';

// The details of a record on its page (device, fleet), like balenaCloud's device details: one grid of
// fields, three per row, each a label over its value; values wrap instead of being cut off.

export const DetailGrid: React.FC<React.PropsWithChildren> = ({ children }) => (
  <Box
    sx={{
      display: 'grid',
      gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))' },
      columnGap: 3,
      rowGap: 2.5,
      fontSize: '14px',
      overflowWrap: 'anywhere',
    }}
  >
    {children}
  </Box>
);

export const DetailLabel = styled('span')(({ theme }) => ({
  'color': theme.palette.text.secondary,
  'fontSize': '11px',
  'fontWeight': 600,
  'letterSpacing': '0.02em',
  'display': 'flex',
  'alignItems': 'center',
  'height': '24px',
  'textTransform': 'uppercase',
  // the edit pencil fits the label's line: labels with and without one are equally high
  '& .MuiIconButton-root, & .MuiButton-root': { height: 24, minHeight: 0, width: 24, minWidth: 0, padding: 2 },
  '& svg': { fontSize: 16 },
  'marginBottom': '2px',
}));

/** One detail: its label (with an edit pencil where it can be changed) over its value. */
export const DetailField: React.FC<React.PropsWithChildren<{ label: React.ReactNode; wide?: boolean }>> = ({
  label,
  wide,
  children,
}) => (
  <Box sx={{ minWidth: 0, ...(wide ? { gridColumn: '1 / -1' } : {}) }}>
    <DetailLabel>{label}</DetailLabel>
    <Box sx={{ minHeight: 24, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5 }}>{children}</Box>
  </Box>
);
