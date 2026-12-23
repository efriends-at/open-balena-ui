import * as React from 'react';
import { TextInput } from 'react-admin';

const asText = (value: string) => value;

/** The value of a tag. It may be empty, but not null as react-admin's inputs make of an empty text. */
export const TagValueInput: React.FC = () => (
  <TextInput label='Value' source='value' defaultValue='' parse={asText} size='large' />
);
