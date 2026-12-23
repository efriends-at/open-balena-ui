import * as React from 'react';

// Open terminals and running file transfers end when their page is left. Navigation that is easily
// clicked by mistake (the switchers in the top bar) asks first while there are any.

let running = 0;

export const hasRemoteActivity = (): boolean => running > 0;

/** Counts the calling component as a running session while `active`. */
export const useRemoteActivity = (active: boolean): void => {
  React.useEffect(() => {
    if (!active) return undefined;
    running += 1;
    return () => {
      running -= 1;
    };
  }, [active]);
};
