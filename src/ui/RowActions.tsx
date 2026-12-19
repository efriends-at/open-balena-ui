import * as React from 'react';
import { DeleteButton, EditButton, ShowButton } from 'react-admin';
import type { DeleteButtonProps, EditButtonProps, ShowButtonProps } from 'react-admin';

/**
 * The icon-only buttons at the end of a list row. Every list uses these, so the buttons look and
 * behave the same everywhere; a list passes only what differs (e.g. `redirect={false}`).
 */

const rowButton = { label: '', size: 'small', variant: 'outlined' } as const;

export const RowEditButton: React.FC<EditButtonProps> = (props) => <EditButton {...rowButton} {...props} />;

export const RowShowButton: React.FC<ShowButtonProps> = (props) => <ShowButton {...rowButton} {...props} />;

export const RowDeleteButton: React.FC<DeleteButtonProps> = (props) => (
  <DeleteButton {...rowButton} mutationMode='optimistic' {...props} />
);
