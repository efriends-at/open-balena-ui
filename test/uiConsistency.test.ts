import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';

// The UI looks and behaves the same everywhere because every page builds on the same few pieces.
// These checks fail when a page goes around them, so a fix made in one of them reaches every page.

const SRC = join(__dirname, '..', 'src');

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

const files = sourceFiles(SRC).map((path) => ({ path: relative(SRC, path), text: readFileSync(path, 'utf8') }));

/** Names imported from `module` with `import { … } from 'module'` (aliases keep their original name). */
const namedImports = (text: string, module: string): string[] =>
  [...text.matchAll(new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*'${module.replace('/', '\\/')}'`, 'g'))].flatMap(
    (match) =>
      match[1]
        .split(',')
        .map((name) => name.trim().split(/\s+as\s+/)[0])
        .filter(Boolean),
  );

const offenders = (allowed: string[], uses: (text: string) => boolean): string[] =>
  files.filter(({ path, text }) => !allowed.includes(path) && uses(text)).map(({ path }) => path);

test('dialogs use the shared Dialog/DialogTitle (close X on every dialog)', () => {
  assert.deepEqual(
    offenders(
      ['ui/AppDialog.tsx'],
      (text) =>
        namedImports(text, '@mui/material').some((name) => name === 'Dialog' || name === 'DialogTitle') ||
        /from '@mui\/material\/Dialog(Title)?'/.test(text),
    ),
    [],
  );
});

test("confirmations use the app's ConfirmationDialog, not react-admin's Confirm", () => {
  assert.deepEqual(
    offenders([], (text) => namedImports(text, 'react-admin').includes('Confirm')),
    [],
  );
});

test('lists and tables use the shared List/Datagrid (same empty and loading state everywhere)', () => {
  assert.deepEqual(
    offenders(['ui/emptyAwareList.tsx', 'ui/AppList.tsx'], (text) =>
      namedImports(text, 'react-admin').some((name) => name === 'Datagrid' || name === 'List'),
    ),
    [],
  );
  assert.deepEqual(
    offenders([], (text) => /\bemptyWhileLoading\b/.test(text)),
    [],
  );
});

test('row actions use the shared RowEditButton/RowShowButton/RowDeleteButton', () => {
  assert.deepEqual(
    offenders(['ui/RowActions.tsx'], (text) => /<(EditButton|ShowButton|DeleteButton)\b/.test(text)),
    [],
  );
});
