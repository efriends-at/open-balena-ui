import * as React from 'react';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';

/** One of a few choices as buttons side by side, as high as the other buttons of a toolbar. */
export const ChoiceButtons = <T extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}): React.ReactElement => (
  <ToggleButtonGroup
    exclusive
    size='small'
    value={value}
    // the pressed button reports null: one is always chosen
    onChange={(_, next: T | null) => next && onChange(next)}
    aria-label={label}
    sx={{ '& .MuiToggleButton-root': { height: 32, px: 1.5, textTransform: 'none' } }}
  >
    {choices.map((choice) => (
      <ToggleButton key={choice.value} value={choice.value}>
        {choice.label}
      </ToggleButton>
    ))}
  </ToggleButtonGroup>
);
