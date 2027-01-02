import React from 'react';
import {
  LinearProgress,
  PaletteMode,
  PaletteOptions,
  ThemeOptions,
  createTheme,
  css,
  responsiveFontSizes,
} from '@mui/material';
import { APP_BAR_HEIGHT, MENU_WIDTH, PAGE_GAP } from './layoutSizes';

// Every control (button, text input, select, autocomplete, toggle) is CONTROL_HEIGHT high, whatever
// size a page asks for, so controls placed next to each other line up everywhere.
const CONTROL_HEIGHT = 32;

// The space between an icon and its label, in every button and menu entry. A flex gap: unlike a margin
// on the icon it is only there when there is a label, so a button with only an icon stays centred.
export const ICON_GAP = 6;

const buttonIcon = {
  'margin': 0,
  '>svg': { fontSize: '20px !important' },
} as const;

const buttonBase = {
  defaultProps: {
    disableElevation: true,
    disableRipple: true,
    color: 'primary' as const,
    variant: 'contained' as const,
    size: 'small' as const,
  },
  styleOverrides: {
    root: {
      textTransform: 'none',
      fontWeight: 'bold',
      borderRadius: 5,
      transition: 'none',
      lineHeight: '1',
      gap: ICON_GAP,
      paddingTop: '0',
      paddingBottom: 0,
    },
    sizeLarge: {
      fontSize: 14,
      height: CONTROL_HEIGHT,
      padding: '0 14px',
    },
    sizeMedium: {
      fontSize: 14,
      height: CONTROL_HEIGHT,
      padding: '0 14px',
    },
    sizeSmall: {
      fontSize: 13,
      height: CONTROL_HEIGHT,
      padding: '0 12px',
    },
    startIcon: buttonIcon,
    endIcon: buttonIcon,
  },
} as const;

const baseTypography: ThemeOptions['typography'] = {
  fontFamily:
    "NeueHansKendrick, system-ui, -apple-system, 'Segoe UI', Roboto, Ubuntu, Cantarell, 'Noto Sans', sans-serif",
} as const;

const monoTypography = {
  fontFamily:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "DejaVu Sans Mono", "Courier New", monospace !important',
};

const createLightPalette = (): PaletteOptions => ({
  mode: 'light',
  primary: {
    main: '#2a506f',
    light: '#4c7190',
    contrastText: '#ffffff',
  },
  secondary: {
    main: '#1496e1',
    light: '#33a7eb',
    contrastText: '#ffffff',
  },
  background: {
    default: '#f8f9fd',
    paper: '#ffffff',
  },
  chip: {
    background: '#c3efff',
    color: '#006387',
  },
  logs: {
    background: '#343434',
    text: {
      default: '#eeeeee',
      error: '#ee6666',
      warning: '#ffee66',
    },
  },
  text: {
    primary: '#23445e',
    secondary: '#4f6b84',
  },
  divider: '#e2e6f0',
});

const createDarkPalette = (): PaletteOptions => ({
  mode: 'dark',
  primary: {
    main: '#6eb8ff',
    light: '#8bcbff',
    contrastText: '#001422',
  },
  secondary: {
    main: '#3fc9ff',
    light: '#64d6ff',
    contrastText: '#001422',
  },
  background: {
    default: '#0d1a26',
    paper: '#142737',
  },
  chip: {
    background: '#1e3a52',
    color: '#a6d7ff',
  },
  logs: {
    background: '#0d1a26',
    text: {
      default: '#eeeeee',
      error: '#ee6666',
      warning: '#ffee66',
    },
  },
  text: {
    primary: '#e0f2ff',
    secondary: '#adc9df',
  },
  divider: '#1f3547',
});

const createCustomTheme = (mode: PaletteMode) => {
  const palette = mode === 'dark' ? createDarkPalette() : createLightPalette();

  let theme = createTheme({
    palette,
    typography: baseTypography,
    monoTypography,
  });

  const isDark = mode === 'dark';
  const cardHeaderBackground = isDark ? '#1c3245' : '#f2f4fa';
  const tableAlternateRow = isDark ? 'rgba(255, 255, 255, 0.04)' : '#f8f9fd';
  const tableHover = isDark ? 'rgba(110, 184, 255, 0.12)' : 'rgba(51, 219, 238, 0.07)';
  const toolbarBackground = isDark ? '#0f1f2c' : theme.palette.text.primary;
  const tooltipImageBackground = isDark ? '#142737' : '#ffffff';
  const tooltipImageBorder = isDark ? '1px solid rgba(160, 200, 255, 0.35)' : '1px solid rgba(97, 97, 97, 0.9)';
  const dialogSecondaryHover = isDark ? 'rgba(110, 184, 255, 0.15)' : 'rgba(42, 80, 111, 0.04)';
  const chipBackground = theme.palette.chip?.background ?? (isDark ? '#1e3a52' : '#c3efff');
  const chipColor = theme.palette.chip?.color ?? (isDark ? '#a6d7ff' : '#006387');
  const menuItemSelected =
    theme.palette.action?.hover ?? (isDark ? 'rgba(110, 184, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)');

  theme = createTheme(theme, {
    components: {
      MuiCssBaseline: {
        styleOverrides: css`
          * {
            font-family:
              NeueHansKendrick,
              system-ui,
              -apple-system,
              Segoe UI,
              Roboto,
              Ubuntu,
              Cantarell,
              Noto Sans,
              sans-serif,
              BlinkMacSystemFont,
              'Segoe UI',
              Roboto,
              'Helvetica Neue',
              Arial,
              'Noto Sans',
              sans-serif,
              'Apple Color Emoji',
              'Segoe UI Emoji',
              'Segoe UI Symbol',
              'Noto Color Emoji' !important;
          }

          html,
          body {
            padding: 0;
            margin: 0;
            line-height: 1.5;
            height: 100%;
            /* the page itself does not scroll, only the content below the top bar (#main-content), so
               its scrollbar starts under the top bar instead of running behind it */
            overflow: hidden;
            background-color: ${theme.palette.background.default};
            color: ${theme.palette.text.primary};
          }

          /* never wider than the window (react-admin: as wide as its content), wide blocks scroll inside */
          .layout {
            min-width: 0 !important;
          }

          .RaLayout-appFrame {
            /* the top bar, as high as it needs to be, and below it the content */
            margin-top: 0 !important;
            height: 100vh;
            height: 100dvh; /* without what a phone's browser covers with its own bars */
          }

          .RaLayout-contentWithSidebar {
            flex: 1 1 0;
            min-height: 0;
          }

          #main-content {
            background: ${theme.palette.background.default} !important;
            padding: ${PAGE_GAP}px !important;
            margin-left: ${MENU_WIDTH}px;
            height: 100%;
            overflow-y: auto;
            /* room for the scrollbar is kept, so content does not shift when a page starts to scroll */
            scrollbar-gutter: stable;
          }

          .menu-hidden ~ #main-content {
            margin-left: 0;
          }

          /* on a phone the side menu lies over the page */
          ${theme.breakpoints.down('sm')} {
            #main-content {
              margin-left: 0;
            }
          }

          .RaShow-card {
            min-width: 0;
          }

          .RaShow-main,
          .RaCreate-main,
          .RaEdit-main {
            margin-top: 0 !important;
          }

          .edit-page,
          .create-page {
            height: 100%;
          }

          .RaCreate-main,
          .RaEdit-main {
            display: flex;
            width: 100%;
            align-items: center !important;
            justify-content: center !important;
            height: 100%;

            > div {
              padding: 30px;
              max-width: 800px;
            }
          }

          .RaList-noResults {
            display: flex;
            flex-direction: column;
            justify-content: center;
            height: 100vh;
          }

          .RaBulkActionsToolbar-toolbar {
            padding-left: 20px !important;
            padding-right: 15px !important;
            align-items: center !important;

            .MuiToolbar-root {
              min-height: 0 !important;
              padding: 0 !important;
            }
          }

          /* List toolbar: filters on the left (may wrap into several rows), Save Filters + Actions on
             the right, aligned with the last filter row. Every control is 32px high (small inputs),
             with 8px gaps, so all items of a row share one line. */
          /* AppList: the active filters' chips sit in a row of their own below the toolbar
             (FilterChipsSlot). Its height is always reserved, so the table never moves when a
             filter is set or removed; chips that do not fit scroll sideways instead of wrapping. */
          .app-list .RaList-actions {
            position: relative;
            padding-bottom: 48px !important;
            /* on a phone too the actions are right of the last filters (react-admin: upside down on a card,
               and squeezed by a long table) */
            flex-direction: row;
            flex-shrink: 0;
            align-items: flex-end !important;
            background: none;

            .MuiToolbar-root {
              position: static;
              background: none;
            }

            .list-filter-row {
              position: absolute;
              left: 0;
              right: 0;
              bottom: 8px;
              height: 32px;
              display: flex;
              align-items: center;
              gap: 16px;
            }

            .list-filter-chips {
              flex: 1 1 auto;
              min-width: 0;
              height: 100%;
              display: flex;
              align-items: center;
              gap: 8px;
              overflow-x: auto;
              overflow-y: hidden;
              scrollbar-width: none;

              .MuiChip-root {
                flex-shrink: 0;
              }
            }

            .list-row-end,
            .list-columns-button {
              flex: 0 0 auto;
              display: flex;
              align-items: center;
              gap: 16px;
            }
          }

          .RaList-actions {
            padding-left: 0;
            padding-bottom: 8px;
            gap: 8px;

            align-items: center !important;

            .MuiToolbar-root {
              align-items: center !important;
              padding: 0 0 0 4px !important;
              min-height: 0 !important;
              gap: 8px;
            }

            & > form {
              min-height: 0 !important;
              padding: 0 !important;
              gap: 8px;
              align-items: center;

              .MuiFormControl-root {
                margin: 0 !important;
              }

              .RaFilterForm-filterFormInput {
                align-items: center;
                margin: 0;
              }

              .RaFilterFormInput-spacer,
              .RaFilterForm-clearFix {
                display: none;
              }
            }

            .MuiButton-sizeSmall,
            .MuiChip-root {
              height: 32px;
            }

            .MuiButton-sizeSmall {
              padding: 0 12px;
              font-size: 13px;
            }
          }

          .RaCreate-main,
          .RaEdit-main {
            .MuiToolbar-root {
              min-height: 0 !important;
              padding: 16px !important;
              background: none !important;
            }

            .RaToolbar-defaultToolbar {
              display: flex;
              justify-content: flex-end !important;

              button {
                flex: 1;
              }

              .ra-delete-button {
                height: ${CONTROL_HEIGHT}px;
                flex: 0.3;
                margin-left: 40px;
              }
            }
          }

          /* create / edit pages shown as popups (RouteDialog): the form fills the dialog, the
             toolbar puts Save on the right (Delete, if any, on the left) */
          .route-dialog {
            .create-page,
            .edit-page {
              height: auto;
            }

            .RaCreate-main,
            .RaEdit-main {
              display: block;
              height: auto;

              > div {
                padding: 0;
                max-width: none;
              }

              > .MuiPaper-root,
              .RaCreate-card,
              .RaEdit-card {
                border: none;
                box-shadow: none;
                border-radius: 0;
              }
            }

            .MuiCardContent-root {
              padding: 8px 24px 0;
            }

            /* the form's toolbar, default or a page's own (Save + Delete) */
            form .MuiToolbar-root,
            form .RaToolbar-defaultToolbar {
              display: flex;
              width: 100%;
              gap: 8px;
              justify-content: flex-start !important;
              margin-top: 0 !important;

              > button,
              > a {
                flex: none !important;
                margin-left: 0 !important;
              }

              > button[type='submit'] {
                order: 1;
                margin-left: auto !important;
              }
            }

            form > .MuiToolbar-root {
              padding: 16px 24px !important;
            }
          }

          .RaDatagrid-tableWrapper {
            /* the row actions end as far from the right edge as the checkbox starts from the left
               (9px), flush with the column button above them */
            td:has(> .MuiToolbar-root):last-child {
              padding-right: 8px;
            }

            td {
              .MuiToolbar-root {
                /* react-admin fixes a toolbar to the bottom of a phone's screen */
                position: static;
                background: none !important;
                min-height: 0 !important;
                padding: 0 !important;
                justify-content: flex-end !important;

                .MuiButtonBase-root {
                  min-width: 0 !important;
                  margin-left: 10px !important;
                }

                .MuiButton-icon,
                button > svg {
                  margin: 0 !important;
                }
              }
            }
          }

          .rdl-actions {
            margin: 0 15px !important;

            button {
              padding: 5px !important;
              margin: 0 !important;
              display: flex;
              align-items: center;
              margin-bottom: 1.5px !important;
              outline: none !important;
            }
          }
        `.styles,
      },

      MuiAppBar: {
        styleOverrides: {
          root: {
            'background': toolbarBackground,
            'color': isDark ? theme.palette.text.primary : '#ffffff',
            'border': 'none',
            'borderRadius': '0',
            // its shadow on scrolled content is a child below it (AppHeader)
            'boxShadow': 'none',
            'overflow': 'visible',
            'minHeight': APP_BAR_HEIGHT,
            'flexShrink': 0,
            'zIndex': theme.zIndex.appBar,
            'justifyContent': 'flex-start',
            'padding': 0,
            'marginLeft': '0 !important',
            'width': '100% !important',
            'left': 0,
            'right': 0,
            '& .MuiToolbar-root': {
              paddingLeft: '0 !important',
              paddingRight: '0 !important',
              width: '100%',
            },

            '.RaAppBar-menuButton': {
              display: 'none',
            },

            '[class$="RaLoadingIndicator-root"]': {
              position: 'relative',
              right: '25px',
            },
          },
        },
      },

      MuiCardHeader: {
        styleOverrides: {
          root: {
            backgroundColor: cardHeaderBackground,
          },
        },
      },

      MuiChip: {
        defaultProps: {
          size: 'small',
        },
        styleOverrides: {
          root: {
            'background': chipBackground,
            'border': 'none',

            '.MuiChip-label, .MuiChip-icon': {
              'color': `${chipColor}!important`,

              '&.MuiChip-labelSmall': {
                padding: '0 12px',
              },
            },
          },
        },
      },

      MuiButton: buttonBase,

      MuiLoadingButton: {
        ...buttonBase,
        defaultProps: {
          ...buttonBase.defaultProps,
          loadingIndicator: React.createElement(LinearProgress, { color: 'inherit' }),
        },
        styleOverrides: {
          ...buttonBase.styleOverrides,
          root: {
            ...buttonBase.styleOverrides.root,

            '.MuiLinearProgress-root': {
              width: '100%',
            },

            '.MuiLoadingButton-loadingIndicator': {
              width: '50%',
            },
          },
        },
      },

      MuiFormHelperText: {
        styleOverrides: {
          root: {
            marginLeft: 0,
            marginTop: 6,
            fontSize: 11,
          },
        },
      },

      MuiInputLabel: {
        defaultProps: {
          variant: 'outlined',
          disableAnimation: true,
          shrink: true,
        },
        styleOverrides: {
          root: {
            transform: 'none',
            fontWeight: 'bold',
            display: 'block',
            position: 'unset',
            lineHeight: 1,
            fontSize: 14,
            color: theme.palette.text.primary,
            marginBottom: 5,
          },
        },
      },

      // the placeholder of an input that is loading: the margin of react-admin's inputs, so nothing moves
      RaLoadingInput: { defaultProps: { margin: 'dense' } },
      MuiTextField: {
        defaultProps: {
          color: 'primary',
          variant: 'outlined',
          size: 'small',
        },
      },

      MuiFormControl: {
        defaultProps: {
          size: 'small',
        },
      },

      MuiAutocomplete: {
        defaultProps: {
          size: 'small',
        },
        styleOverrides: {
          // the input root is CONTROL_HEIGHT high (MuiOutlinedInput); center the text and chips in it
          inputRoot: {
            'paddingTop': '0 !important',
            'paddingBottom': '0 !important',
            '.MuiAutocomplete-input': {
              paddingTop: '0 !important',
              paddingBottom: '0 !important',
            },
            // the arrow is as far from the right edge as the text from the left one
            '.MuiAutocomplete-endAdornment': {
              right: '7px !important',
            },
          },
        },
      },

      MuiToggleButton: {
        styleOverrides: {
          root: {
            height: CONTROL_HEIGHT,
          },
        },
      },

      // Login form: inputs span the card like the sign-in button (equal margins on both sides).
      RaLoginForm: {
        styleOverrides: {
          root: {
            '& .MuiFormControl-root': {
              width: '100%',
            },
          },
        },
      },

      MuiOutlinedInput: {
        styleOverrides: {
          notchedOutline: {
            borderWidth: '1px !important',
            borderColor: theme.palette.text.disabled,
          },
          // with the free space around the icon this is the 10px the text has on the left (input, below)
          adornedEnd: {
            paddingRight: 4,
          },
          root: {
            'borderRadius': 5,
            'height': CONTROL_HEIGHT,
            'fontSize': 14,
            'lineHeight': 1,
            'background': theme.palette.background.paper,

            '&.MuiInputBase-multiline': {
              height: 'auto',
            },

            '.MuiInputAdornment-root': {
              color: theme.palette.text.disabled,
              marginRight: 4,
            },

            // the icon at the end is as wide as react-admin's clear button, which takes its place as soon as there
            // is text: the field keeps its width and the icon its position
            '.MuiInputAdornment-positionEnd': {
              minWidth: 24,
              flexShrink: 0,
              justifyContent: 'center',
            },

            '&.Mui-focused .MuiInputAdornment-root': {
              color: theme.palette.primary.main,
            },

            'input': {
              padding: '7px 10px',
              fontSize: 14,
              height: 'auto',
            },

            // an icon button in the field (show password, clear) fits inside the field's height
            '.MuiInputAdornment-root .MuiIconButton-root': {
              padding: '4px 6px',
            },

            '.MuiSelect-select': {
              paddingTop: 0,
              paddingBottom: 0,
              display: 'flex',
              alignItems: 'center',
            },

            '&.MuiInputBase-sizeSmall': {
              '.MuiInputAdornment-root': {
                marginRight: 0,

                svg: {
                  width: 18,
                  height: 18,
                },
              },
            },

            'fieldset legend': {
              maxWidth: '0.01px !important',
            },

            '&.Mui-focused .MuiSelect-iconOutlined': {
              color: theme.palette.primary.main,
            },
          },
        },
      },

      MuiPaper: {
        styleOverrides: {
          root: {
            background: theme.palette.background.paper,
            borderRadius: 10,
            boxShadow: isDark ? 'rgba(0, 0, 0, 0.45) 0px 10px 30px -12px' : 'rgba(0, 0, 0, 0.1) 0px 0px 6px 0px',
            border: `1px solid ${theme.palette.divider}`,
            overflow: 'hidden',
          },
        },
      },

      MuiSelect: {
        defaultProps: {
          size: 'small',
        },
        styleOverrides: {
          select: {
            minHeight: 0,
          },
        },
      },

      // Opening a dropdown must not touch the page: MUI's scroll lock hides the
      // body scrollbar and pads the body, which shifts the layout and stops scrolling.
      MuiMenu: {
        defaultProps: {
          disableScrollLock: true,
        },
      },
      MuiPopover: {
        defaultProps: {
          disableScrollLock: true,
        },
      },
      // the same for every dialog: the page underneath keeps its scroll bar and does not shift
      MuiDialog: {
        defaultProps: {
          disableScrollLock: true,
        },
      },

      MuiMenuItem: {
        defaultProps: {
          disableRipple: true,
        },
        styleOverrides: {
          root: {
            '&.Mui-selected': {
              background: `${menuItemSelected}!important`,
            },
            '&[role="option"]': {
              paddingTop: 12,
              paddingBottom: 12,
            },
          },
        },
      },

      MuiLink: {
        styleOverrides: {
          root: {
            '&, *': {
              color: `${theme.palette.secondary.main}!important`,
            },
            '&:hover': {
              textDecoration: 'underline',
            },
          },
        },
      },

      MuiTable: {
        defaultProps: {
          size: 'medium',
        },
        styleOverrides: {
          root: {
            'borderColor': theme.palette.divider,

            // column titles stay on one line; a title longer than its column ends in '…' (the
            // sort tooltip shows the full name)
            'th': {
              'textTransform': 'uppercase',
              'fontSize': '12px',
              'fontWeight': 'bold',
              'backgroundColor': `${cardHeaderBackground}!important`,
              'whiteSpace': 'nowrap',
              'maxWidth': 180,
              'overflow': 'hidden',
              'textOverflow': 'ellipsis',
              '.MuiTableSortLabel-root': {
                display: 'inline',
              },
              // the arrow is centred on the title's capitals ('middle' alone centres on lower case)
              '.MuiTableSortLabel-icon': {
                verticalAlign: 'middle',
                position: 'relative',
                top: 'calc((1ex - 1cap) / 2)',
              },
            },

            // compact rows: the tallest thing in a row is a 32px control (CONTROL_HEIGHT), which
            // keeps 6px above and below; checkboxes and icon buttons are shrunk to fit
            'th, td': {
              border: 'none',
              paddingTop: 6,
              paddingBottom: 6,
            },
            'thead th': {
              height: CONTROL_HEIGHT + 12,
            },
            '.MuiCheckbox-root, td .MuiIconButton-root': {
              padding: 4,
            },

            // cells stay on one line too; longer text ends in '…' (AppList shows the full text
            // as a tooltip), a row of chips is cut at the column's edge
            'td': {
              height: CONTROL_HEIGHT + 12,
              whiteSpace: 'nowrap',
              maxWidth: 320,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            },
            // reference lists (SingleFieldList, a Stack) and other wrapping rows inside a cell
            'td .MuiStack-root, td [class*="RaSingleFieldList-root"], td .connection-last-connected': {
              flexWrap: 'nowrap !important',
            },

            'tbody tr:nth-of-type(even)': {
              backgroundColor: tableAlternateRow,
            },

            'tr.MuiTableRow-hover:hover': {
              backgroundColor: `${tableHover}!important`,
            },

            // the checkbox column stays in place while a wide table scrolls sideways; its cells
            // are opaque (paper under the row's own, translucent colour) so nothing shows through
            '& .MuiTableCell-paddingCheckbox:first-of-type': {
              position: 'sticky',
              left: 0,
              zIndex: 2,
            },
            '& td.MuiTableCell-paddingCheckbox:first-of-type': {
              backgroundColor: theme.palette.background.paper,
            },
            '& tbody tr:nth-of-type(even) > td.MuiTableCell-paddingCheckbox:first-of-type': {
              backgroundImage: `linear-gradient(${tableAlternateRow}, ${tableAlternateRow})`,
            },
            '& tr.MuiTableRow-hover:hover > td.MuiTableCell-paddingCheckbox:first-of-type': {
              backgroundImage: `linear-gradient(${tableHover}, ${tableHover})`,
            },
            '& th.MuiTableCell-paddingCheckbox:first-of-type': {
              zIndex: 3,
            },
          },
        },
      },

      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            '&.isImage': {
              background: tooltipImageBackground,
              border: tooltipImageBorder,
              textAlign: 'center',
            },
          },
        },
      },

      MuiDialogContent: {
        styleOverrides: {
          root: {
            'padding': '0 24px 24px',
            // the action bar below brings its own space
            '&:has(+ .MuiDialogActions-root)': { paddingBottom: 0 },
          },
        },
      },

      MuiDialogActions: {
        styleOverrides: {
          root: {
            'display': 'flex',
            'justifyContent': 'space-between',
            'padding': '30px 24px 20px',

            '&:not(.custom)': {
              '.MuiButton-root': {
                '&.MuiButton-containedPrimary': {
                  color: theme.palette.primary.contrastText,
                },

                '&:first-of-type': {
                  'background': 'none',
                  'border': `1px solid ${theme.palette.primary.light}`,
                  'color': theme.palette.primary.main,

                  '&:hover': {
                    background: dialogSecondaryHover,
                    border: `1px solid ${theme.palette.primary.main}`,
                  },
                },

                '.MuiButton-icon': {
                  display: 'none',
                },
              },
            },
          },
        },
      },
    },
  } as Record<string, unknown>);

  return responsiveFontSizes(theme);
};

const customTheme = createCustomTheme('light');

export { createCustomTheme, customTheme };
export default createCustomTheme;
