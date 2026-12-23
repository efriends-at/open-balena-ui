/**
 * The page content scrolls inside #main-content (below the top bar), not the window: code that
 * scrolls "the page" scrolls this element.
 */
export const contentScroller = (): HTMLElement | null => document.getElementById('main-content');

export const contentScrollTop = (): number => contentScroller()?.scrollTop ?? 0;

/** Calls back when the content scrolls, also after its element was replaced. Returns the unsubscribe function. */
export const onContentScroll = (callback: () => void): (() => void) => {
  const listener = (event: Event) => {
    if (event.target === contentScroller()) callback();
  };
  // scroll events do not bubble, but they can be captured
  document.addEventListener('scroll', listener, { capture: true, passive: true });
  return () => document.removeEventListener('scroll', listener, { capture: true });
};

export const scrollContentToTop = (): void => {
  contentScroller()?.scrollTo(0, 0);
};
