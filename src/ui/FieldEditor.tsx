import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  DialogActions,
  DialogContent,
  FormControlLabel,
  ListSubheader,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { Dialog, DialogTitle } from './AppDialog';
import * as React from 'react';
import { useDataProvider, useNotify, useRecordContext, useRefresh, useResourceContext } from 'react-admin';
import type { OpenBalenaDataProvider } from '../dataProvider/openBalenaDataProvider';
import type { ResourceRecord } from '../types/resource';
import type { ResolvedDeviceActionTarget } from '../lib/deviceRefresh';
import { inSentence, t } from '../i18n';

export interface Choice {
  id: number | string;
  name: string;
  knownIssues?: string[];
  targetVersion?: string;
  updateData?: Record<string, unknown>;
  // an older version: not saved here, handed to onChooseOlder
  downgrade?: boolean;
}

/** A running save, for a page that follows its effect (the device page). */
export interface TrackedSave {
  acknowledge: (target?: ResolvedDeviceActionTarget) => void;
  cancel: () => void;
  /** instead of refreshing the whole page */
  refresh: () => void;
}

export interface FieldEditorProps {
  source: string;
  title: string;
  children?: React.ReactNode;
  currentValue?: number | string | null;
  emptyLabel?: string;
  emptyChoiceLast?: boolean;
  defaultToFirstChoice?: boolean;
  notice?: React.ReactNode;
  iconOnly?: boolean;
  loadChoices?: (dataProvider: OpenBalenaDataProvider, record: ResourceRecord) => Promise<Choice[]>;
  multiline?: boolean;
  required?: boolean;
  saveChoice?: (
    dataProvider: OpenBalenaDataProvider,
    record: ResourceRecord,
    choice: Choice,
  ) => Promise<void | ResolvedDeviceActionTarget>;
  /** saves a typed value that is not a field of the record */
  saveValue?: (value: number | string | null) => Promise<void>;
  /** why a value cannot be saved */
  validate?: (value: number | string) => string | undefined;
  trackSave?: (value: number | string | null, choice: Choice | undefined) => TrackedSave | undefined;
  updateData?: (value: number | string | null, record: ResourceRecord) => Record<string, unknown>;
  onUpdated?: (value: number | string | null) => Promise<void>;
  // older versions behind a checkbox; choosing one closes this dialog and calls onChooseOlder
  loadOlderChoices?: (dataProvider: OpenBalenaDataProvider, record: ResourceRecord) => Promise<Choice[]>;
  olderLabel?: string;
  onChooseOlder?: (choice: Choice) => void;
}

/** An edit button and its dialog for one field of the surrounding record. */
export const FieldEditor: React.FC<FieldEditorProps> = ({
  source,
  title,
  children,
  currentValue,
  emptyLabel,
  emptyChoiceLast = false,
  defaultToFirstChoice = false,
  notice,
  iconOnly = false,
  loadChoices,
  multiline = false,
  required = false,
  saveChoice,
  saveValue,
  validate,
  trackSave,
  updateData,
  onUpdated,
  loadOlderChoices,
  olderLabel = t('Show older versions'),
  onChooseOlder,
}) => {
  const record = useRecordContext<ResourceRecord>();
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const notify = useNotify();
  const refresh = useRefresh();
  const resource = useResourceContext();
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState<number | string>('');
  const [initialValue, setInitialValue] = React.useState<number | string>('');
  const [choices, setChoices] = React.useState<Choice[]>();
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [showOlder, setShowOlder] = React.useState(false);
  const [olderChoices, setOlderChoices] = React.useState<Choice[]>();
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const choiceRequest = React.useRef(0);

  React.useEffect(() => {
    return () => {
      choiceRequest.current++;
    };
  }, []);

  const closeDialog = () => {
    choiceRequest.current++;
    setOpen(false);
  };

  const openDialog = () => {
    if (!record) return;
    const request = ++choiceRequest.current;
    const startingValue = currentValue ?? '';
    setInitialValue(startingValue);
    setValue(startingValue);
    setChoices(undefined);
    setShowOlder(false);
    setOlderChoices(undefined);
    setLoading(Boolean(loadChoices));
    setOpen(true);
    if (!loadChoices) return;

    loadChoices(dataProvider, record)
      .then((loadedChoices) => {
        if (choiceRequest.current === request) {
          setChoices(loadedChoices);
          if (defaultToFirstChoice && startingValue === '' && loadedChoices[0]) {
            setValue(loadedChoices[0].id);
          }
        }
      })
      .catch((error: unknown) => {
        if (choiceRequest.current === request) {
          notify(
            error instanceof Error
              ? error.message
              : t('Unable to load %{title} choices.', { title: inSentence(title) }),
            {
              type: 'error',
            },
          );
          closeDialog();
        }
      })
      .finally(() => {
        if (choiceRequest.current === request) setLoading(false);
      });
  };

  if (!record || !resource) return null;

  const problem = value === initialValue ? undefined : validate?.(value);
  const toggleOlder = (checked: boolean) => {
    setShowOlder(checked);
    if (!checked) {
      if (olderChoices?.some((choice) => String(choice.id) === String(value))) setValue(initialValue);
      return;
    }
    if (olderChoices || !loadOlderChoices) return;
    const request = choiceRequest.current;
    setLoadingOlder(true);
    loadOlderChoices(dataProvider, record)
      .then((loaded) => {
        if (choiceRequest.current === request)
          setOlderChoices(loaded.map((choice) => ({ ...choice, downgrade: true })));
      })
      .catch((error: unknown) => {
        if (choiceRequest.current === request)
          notify(error instanceof Error ? error.message : t('Unable to load older versions.'), { type: 'error' });
      })
      .finally(() => {
        if (choiceRequest.current === request) setLoadingOlder(false);
      });
  };
  const allChoices = [...(choices ?? []), ...(showOlder ? (olderChoices ?? []) : [])];
  const selectedOlder = olderChoices?.find((choice) => showOlder && String(choice.id) === String(value));

  const save = async () => {
    if (selectedOlder) {
      closeDialog();
      onChooseOlder?.(selectedOlder);
      return;
    }
    if ((required && value === '') || problem) return;
    const nextValue = value === '' ? null : value;
    setSaving(true);
    let fieldUpdated = false;
    let tracked: TrackedSave | undefined;
    const refreshRecord = () => (tracked ? tracked.refresh() : refresh());
    try {
      const selectedChoice = choices?.find((choice) => String(choice.id) === String(value));
      tracked = trackSave?.(nextValue, selectedChoice);
      let resolvedTarget: ResolvedDeviceActionTarget | undefined;
      if (selectedChoice && saveChoice) {
        resolvedTarget = (await saveChoice(dataProvider, record, selectedChoice)) ?? undefined;
      } else if (saveValue) {
        await saveValue(nextValue);
      } else {
        await dataProvider.update(resource, {
          id: record.id,
          data: selectedChoice?.updateData ?? (updateData ? updateData(nextValue, record) : { [source]: nextValue }),
          previousData: record,
        });
      }
      fieldUpdated = true;
      tracked?.acknowledge(resolvedTarget);
      await onUpdated?.(nextValue);
      notify(t('%{title} updated.', { title }), { type: 'success' });
      closeDialog();
      refreshRecord();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('Unable to update %{title}.', { title: inSentence(title) });
      notify(
        fieldUpdated
          ? t('%{title} updated, but related records could not be reconciled: %{error}', { title, error: message })
          : message,
        {
          type: 'error',
        },
      );
      if (!fieldUpdated) tracked?.cancel();
      if (fieldUpdated) {
        closeDialog();
        refreshRecord();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {iconOnly ? (
        <Button
          aria-label={t('Edit %{title}', { title: inSentence(title) })}
          variant='text'
          color='inherit'
          size='small'
          onClick={openDialog}
          sx={{
            'minWidth': 0,
            'ml': 0.25,
            'p': 0.25,
            'backgroundColor': 'transparent',
            'verticalAlign': 'middle',
            '&:hover': { backgroundColor: 'transparent' },
          }}
        >
          <EditOutlinedIcon sx={{ fontSize: '1rem' }} />
        </Button>
      ) : (
        <Button
          variant='text'
          color='inherit'
          size='small'
          onClick={openDialog}
          endIcon={<EditOutlinedIcon fontSize='inherit' />}
          sx={{
            'minWidth': 0,
            'p': 0,
            'backgroundColor': 'transparent',
            'textTransform': 'none',
            'verticalAlign': 'baseline',
            '&:hover': { backgroundColor: 'transparent' },
          }}
        >
          {children}
        </Button>
      )}
      <Dialog open={open} onClose={saving ? undefined : closeDialog} fullWidth maxWidth='sm'>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          {notice}
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
              <CircularProgress size={28} />
            </Box>
          ) : choices ? (
            <>
              <TextField
                select
                fullWidth
                margin='normal'
                label={title}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                SelectProps={{
                  renderValue: (selected) =>
                    allChoices.find((choice) => String(choice.id) === String(selected))?.name ??
                    emptyLabel ??
                    String(selected),
                }}
              >
                {!required && !emptyChoiceLast && <MenuItem value=''>{emptyLabel ?? t('None')}</MenuItem>}
                {choices.map((choice) => (
                  <MenuItem
                    key={choice.id}
                    value={choice.id}
                    sx={{ alignItems: 'flex-start', py: choice.knownIssues?.length ? 1.5 : 1 }}
                  >
                    <Box sx={{ width: '100%' }}>
                      <Typography>{choice.name}</Typography>
                      {choice.knownIssues?.map((issue, index) => (
                        <Box
                          key={`${choice.id}-issue-${index}`}
                          sx={{
                            alignItems: 'flex-start',
                            bgcolor: 'action.hover',
                            borderLeft: 3,
                            borderColor: 'warning.main',
                            display: 'flex',
                            gap: 1,
                            mt: 1,
                            p: 1,
                            whiteSpace: 'normal',
                          }}
                        >
                          <WarningAmberIcon color='warning' sx={{ fontSize: '1rem', mt: 0.25 }} />
                          <Typography variant='body2'>{issue}</Typography>
                        </Box>
                      ))}
                    </Box>
                  </MenuItem>
                ))}
                {!required && emptyChoiceLast && <MenuItem value=''>{emptyLabel ?? t('None')}</MenuItem>}
                {showOlder && olderChoices?.length ? (
                  <ListSubheader>{t('Older versions (downgrade)')}</ListSubheader>
                ) : null}
                {showOlder &&
                  olderChoices?.map((choice) => (
                    <MenuItem key={`older-${choice.id}`} value={choice.id}>
                      {choice.name}
                    </MenuItem>
                  ))}
              </TextField>
              {loadOlderChoices && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        size='small'
                        checked={showOlder}
                        onChange={(event) => toggleOlder(event.target.checked)}
                      />
                    }
                    label={olderLabel}
                  />
                  {loadingOlder && <CircularProgress size={16} />}
                </Box>
              )}
              {selectedOlder && (
                <Alert severity='warning' sx={{ mt: 1 }}>
                  {t(
                    'A downgrade resets the supervisor database and installs the older supervisor on the device. You confirm it in the next step.',
                  )}
                </Alert>
              )}
            </>
          ) : (
            <TextField
              autoFocus
              fullWidth
              margin='normal'
              label={title}
              multiline={multiline}
              minRows={multiline ? 4 : undefined}
              value={value}
              error={Boolean(problem)}
              helperText={problem}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button variant='outlined' onClick={closeDialog} disabled={saving}>
            {t('Cancel')}
          </Button>
          <Button
            variant='contained'
            onClick={save}
            disabled={saving || loading || (required && value === '') || Boolean(problem) || value === initialValue}
          >
            {saving ? t('Saving...') : selectedOlder ? t('Continue') : t('Save')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
