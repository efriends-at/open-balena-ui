/**
 * The page content scrolls inside #main-content (below the top bar), not the window: code that
 * scrolls "the page" scrolls this element.
 */
export const contentScroller = (): HTMLElement | null => document.getElementById('main-content');

export const scrollContentToTop = (): void => {
  contentScroller()?.scrollTo(0, 0);
};
