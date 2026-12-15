# TODO

## Hint when a new dashboard version is online

Tabs that stay open keep running old code after a deploy. Show a notice like balenaCloud's
("A new version is available" + reload button) instead of reloading on its own, so open forms,
terminals and log views are not lost.

- Use react-admin's built-in `<CheckForApplicationUpdate />` in the layout (`treeLayout` in
  `src/App.tsx`); it hashes `index.html` and compares it periodically.
- `interval`: 5 minutes instead of the default 1 hour; `url: '/'` instead of the current route.
- Custom notification in the dashboard's style with a "Reload" button.
- Serve `index.html` with `Cache-Control: no-cache` (server), so the check and the reload get the
  fresh page; the assets have hashed names anyway.
- Known gaps: no extra check when the tab regains focus; a tab opened during a deploy may take the
  new hash as its baseline and miss the notice.
- Rejected: service-worker solutions (`vite-plugin-pwa`), their caching tends to cause trouble after
  deploys.
