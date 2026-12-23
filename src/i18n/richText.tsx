import * as React from 'react';
import { tParts } from '.';

/** t() for a sentence with elements in it: richText('Install %{version}?', { version: <strong>20</strong> }). */
export const richText = (text: string, elements: Record<string, React.ReactNode>): React.ReactNode =>
  tParts(text, elements).map((part, index) => <React.Fragment key={index}>{part}</React.Fragment>);
