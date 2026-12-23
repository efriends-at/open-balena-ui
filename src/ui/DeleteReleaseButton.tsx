import DeleteIcon from '@mui/icons-material/Delete';
import { Button, ButtonProps } from '@mui/material';
import React, { useState } from 'react';
import {
  DataProvider,
  Identifier,
  useNotify,
  useRecordContext,
  useRedirect,
  useRefresh,
  useResourceContext,
  useUnselectAll,
} from 'react-admin';
import { useDeleteRelease, useDeleteReleaseBulk } from '../lib/release';
import { releaseUsage, releaseUsageMessage, runReleaseDelete } from '../lib/releaseDeleteFlow';
import versions from '../versions';
import environment from '../lib/reactAppEnv';
import { ConfirmationDialog } from './ConfirmationDialog';
import { t, tn } from '../i18n';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);

interface DeleteReleaseButtonProps {
  /** disabled without a selection (list toolbars) */
  disabled?: boolean;
  selectedIds?: Identifier[];
  context: DataProvider;
  /** Where to go after a successful delete ('list' by default); false stays on the current page. */
  redirect?: string | false;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  sx?: ButtonProps['sx'];
  children?: React.ReactNode;
  color?: ButtonProps['color'];
}

export const DeleteReleaseButton: React.FC<DeleteReleaseButtonProps> = ({
  disabled: disabledProp = false,
  selectedIds,
  context,
  redirect: redirectTo = 'list',
  variant = 'contained',
  size,
  sx,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const notify = useNotify();
  const redirect = useRedirect();
  const refresh = useRefresh();
  // react-admin's redirect() needs the resource name for 'list'/'show'/... targets; without it, it
  // throws "Cannot create a link without a resource" after an otherwise successful delete.
  const resource = useResourceContext() ?? 'release';
  const unselectAll = useUnselectAll(resource);
  const deleteRelease = useDeleteRelease();
  const deleteReleaseBulk = useDeleteReleaseBulk();
  const [checking, setChecking] = useState(false);
  const record = useRecordContext<Record<string, unknown>>();

  const handleSubmit = async () => {
    const isBulk = Boolean(selectedIds?.length);
    await runReleaseDelete({
      performDelete: () => (isBulk ? deleteReleaseBulk(selectedIds!) : deleteRelease(record)),
      notifySuccess: () => notify(t('Release(s) successfully deleted'), { type: 'success' }),
      notifyFailure: (message) =>
        notify(t('Failed to delete release(s): %{error}', { error: message }), { type: 'error' }),
      afterSuccess: [
        ...(isBulk ? [() => unselectAll()] : []),
        () => refresh(),
        ...(redirectTo ? [() => redirect(redirectTo, resource)] : []),
      ],
    });
    setOpen(false);
  };

  const recordId = (record as { id?: Identifier } | undefined)?.id;
  const ids = selectedIds?.length ? selectedIds : recordId != null ? [recordId] : [];

  // Whether the releases are in use is checked on click, for all of them at once: checking every
  // row (and every selection change) up front fired dozens of parallel requests, which the API
  // answered with 500s.
  const openDialog = async () => {
    setChecking(true);
    try {
      const inUse = releaseUsageMessage(await releaseUsage(context, ids, isPinnedOnRelease));
      if (inUse) {
        notify(
          tn(ids.length, 'Cannot delete: release is %{usage}', 'Cannot delete: releases are %{usage}', {
            usage: inUse,
          }),
          { type: 'warning' },
        );
        return;
      }
      setOpen(true);
    } catch (error) {
      notify(
        t('Could not check whether the release(s) are in use: %{error}', { error: (error as Error)?.message ?? error }),
        {
          type: 'error',
        },
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <Button
        onClick={openDialog}
        variant={variant}
        color='error'
        startIcon={<DeleteIcon />}
        size={size}
        sx={sx}
        disabled={disabledProp || checking || ids.length === 0}
      >
        {children}
      </Button>

      <ConfirmationDialog
        open={open}
        title={t('Delete Release(s)')}
        content={t('Note: this action will be irreversible')}
        onConfirm={handleSubmit}
        onClose={() => setOpen(false)}
        confirmButtonText={t('Delete')}
      />
    </>
  );
};

export default DeleteReleaseButton;
