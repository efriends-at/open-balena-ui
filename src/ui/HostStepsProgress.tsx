import React from 'react';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import RemoveIcon from '@mui/icons-material/Remove';
import { Alert, Box, Checkbox, Chip, CircularProgress, LinearProgress, Typography, useTheme } from '@mui/material';
import { logFontFamily } from '../lib/deviceLogs';
import { stepsProgress, type HostStepsState, type StepStatus } from '../lib/hostSteps';
import { t, tn } from '../i18n';

const StepIcon: React.FC<{ status: StepStatus }> = ({ status }) => {
  if (status === 'running') return <CircularProgress size={16} />;
  if (status === 'done') return <CheckCircleOutlineIcon fontSize='small' color='success' />;
  if (status === 'failed') return <ErrorOutlineIcon fontSize='small' color='error' />;
  if (status === 'skipped') return <RemoveIcon fontSize='small' color='disabled' />;
  return <RadioButtonUncheckedIcon fontSize='small' color='disabled' />;
};

export const succeeded = (state: HostStepsState<string>): boolean => !!state.ok && !state.error;

/** The steps of a host OS job with their status, a progress bar, the result and the command output. */
export const HostStepsProgress = <S extends string>({
  state,
  labels,
  notes,
  success,
  failure,
}: {
  state: HostStepsState<S>;
  labels: Record<S, string>;
  /** shown at the right of a step */
  notes?: Partial<Record<S, string>>;
  success: React.ReactNode;
  failure: React.ReactNode;
}) => {
  const theme = useTheme();
  const [outputOpen, setOutputOpen] = React.useState(false);
  const outputRef = React.useRef<HTMLPreElement>(null);
  const failed = state.finished && !succeeded(state);
  // a failure shows its output right away
  React.useEffect(() => {
    if (failed) setOutputOpen(true);
  }, [failed]);
  React.useEffect(() => {
    if (outputOpen && outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [outputOpen, state.output.length]);
  const { background, text } = theme.palette.logs;

  return (
    <>
      <Box component='ol' sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {state.steps.map((entry) => (
          <Box
            component='li'
            key={entry.step}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              py: 0.5,
              color: entry.status === 'pending' || entry.status === 'skipped' ? 'text.secondary' : 'text.primary',
            }}
          >
            <Box sx={{ width: 20, flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
              <StepIcon status={entry.status} />
            </Box>
            <Typography variant='body2'>
              {labels[entry.step]}
              {entry.status === 'skipped' ? t(' (skipped)') : ''}
            </Typography>
            {notes?.[entry.step] ? (
              <Typography variant='body2' color='text.secondary' sx={{ ml: 'auto', whiteSpace: 'nowrap' }}>
                {notes[entry.step]}
              </Typography>
            ) : null}
          </Box>
        ))}
      </Box>
      <LinearProgress
        variant='determinate'
        value={stepsProgress(state)}
        color={state.finished ? (succeeded(state) ? 'success' : 'error') : 'primary'}
        sx={{ height: 6, borderRadius: 3, mt: 1.5 }}
      />
      {state.finished && (
        <Alert severity={succeeded(state) ? 'success' : 'error'} sx={{ mt: 2 }}>
          {succeeded(state) ? success : failure}
        </Alert>
      )}
      <Box sx={{ mt: 2, borderRadius: 1, overflow: 'hidden', backgroundColor: background, color: text.default }}>
        <Box
          component='button'
          type='button'
          onClick={() => setOutputOpen((open) => !open)}
          aria-expanded={outputOpen}
          sx={{
            all: 'unset',
            boxSizing: 'border-box',
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            px: 1,
            height: 32,
            cursor: 'pointer',
            fontSize: '0.8rem',
          }}
        >
          {outputOpen ? <ExpandMoreIcon fontSize='small' /> : <ChevronRightIcon fontSize='small' />}
          {t('Command output')}{' '}
          <Box component='span' sx={{ ml: 'auto', opacity: 0.7 }}>
            {tn(state.output.length, '%{count} line', '%{count} lines')}
          </Box>
        </Box>
        {outputOpen && (
          <Box
            component='pre'
            ref={outputRef}
            sx={{
              m: 0,
              px: 1.5,
              py: 1,
              maxHeight: 240,
              overflow: 'auto',
              borderTop: '1px solid rgba(255,255,255,0.12)',
              fontSize: '0.8rem',
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              fontFamily: logFontFamily,
            }}
          >
            {state.output.length ? state.output.join('\n') : t('No output yet.')}
          </Box>
        )}
      </Box>
    </>
  );
};

/** A bordered option with a checkbox, its title (and a tag) and a line about what it does. */
export const OptionCard: React.FC<{
  title: React.ReactNode;
  detail?: React.ReactNode;
  tag?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children?: React.ReactNode;
}> = ({ title, detail, tag, checked, disabled, onChange, children }) => (
  <Box
    component='label'
    sx={{
      display: 'flex',
      gap: 1,
      alignItems: 'flex-start',
      p: 1,
      mb: 1,
      border: 1,
      borderColor: 'divider',
      borderRadius: 1,
      cursor: disabled ? 'default' : 'pointer',
    }}
  >
    <Checkbox
      size='small'
      sx={{ p: 0.5 }}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
    <Box sx={{ flex: 1, minWidth: 0 }}>
      {/* a div: the tag is one too, which a paragraph must not contain */}
      <Typography component='div' variant='body2' sx={{ fontWeight: 600 }}>
        {title}
        {tag && <Chip size='small' color='warning' label={tag} sx={{ ml: 1, height: 20, fontSize: '0.7rem' }} />}
      </Typography>
      {detail ? (
        <Typography variant='body2' color='text.secondary'>
          {detail}
        </Typography>
      ) : null}
      {children}
    </Box>
  </Box>
);
