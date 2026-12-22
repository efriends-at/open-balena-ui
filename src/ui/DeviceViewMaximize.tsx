import * as React from 'react';
import { contentScroller, scrollContentToTop } from '../lib/contentScroll';
import type { PanelMaximize } from './Panel';

// Maximize a panel of the device summary (logs, terminal) to the whole content area below the
// device tab bar, like balenaCloud. The layout keeps the panels mounted and only hides the others,
// so terminal sessions and the log buffer survive maximizing and restoring.

export type MaximizablePanel = 'logs' | 'terminal';

interface DeviceViewMaximizeValue {
  maximized: MaximizablePanel | null;
  toggle: (panel: MaximizablePanel) => void;
  height: number;
}

const DeviceViewMaximizeContext = React.createContext<DeviceViewMaximizeValue | null>(null);

export const DeviceViewMaximizeProvider = DeviceViewMaximizeContext.Provider;

/** a panel's maximize control; undefined outside the device layout (panels then keep their own behaviour) */
export const usePanelMaximize = (panel: MaximizablePanel): PanelMaximize | undefined => {
  const context = React.useContext(DeviceViewMaximizeContext);
  return context
    ? { active: context.maximized === panel, toggle: () => context.toggle(panel), height: context.height }
    : undefined;
};

/** state + Escape to restore + the height that fills the window below `anchor` */
export const useDeviceViewMaximizeState = (anchor: React.RefObject<HTMLElement | null>) => {
  const [maximized, setMaximized] = React.useState<MaximizablePanel | null>(null);
  // never unlimited, not even before the first measurement: scrolled content would jump to its top
  const [height, setHeight] = React.useState(() => window.innerHeight);
  const toggle = React.useCallback(
    (panel: MaximizablePanel) => setMaximized((current) => (current === panel ? null : panel)),
    [],
  );

  React.useLayoutEffect(() => {
    if (!maximized) return;
    scrollContentToTop();
    const measure = () => {
      const top = anchor.current?.getBoundingClientRect().top ?? 0;
      // 7.5px card margin above and below, and the scrolling content area's own bottom padding
      const content = contentScroller();
      const contentPadding = content ? parseFloat(getComputedStyle(content).paddingBottom) || 0 : 0;
      setHeight(Math.max(300, window.innerHeight - top - 15 - contentPadding));
    };
    measure();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMaximized(null);
    };
    window.addEventListener('resize', measure);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('keydown', escape);
    };
  }, [maximized, anchor]);

  const value = React.useMemo(() => ({ maximized, toggle, height }), [maximized, toggle, height]);
  return { value, maximized };
};
