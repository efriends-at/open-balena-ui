import * as React from 'react';
import { useLocation } from 'react-router-dom';
import { scrollContentToTop } from '../lib/contentScroll';

/** A new page starts at its top (react-admin only resets the window, which no longer scrolls). */
export const ScrollContentToTop: React.FC = () => {
  const { pathname } = useLocation();
  React.useLayoutEffect(() => {
    scrollContentToTop();
  }, [pathname]);
  return null;
};
