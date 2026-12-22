import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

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

test('icons in buttons are startIcon/endIcon: the theme sets their size and distance to the label', () => {
  assert.deepEqual(
    offenders([], (text) => /<\w+Icon\b[^>]*(\bmr:|marginRight)[^>]*\/>\s*(\{' '\}|[A-Za-z]|\{children\})/.test(text)),
    [],
  );
});

test('action menus use the shared ActionMenu', () => {
  assert.deepEqual(
    offenders(['ui/ActionMenu.tsx'], (text) => /^\s*Actions\s*$/m.test(text) && /ArrowDropDownIcon/.test(text)),
    [],
  );
});

test('"current → target" versions are drawn by VersionTransition', () => {
  assert.deepEqual(
    offenders(['ui/VersionTransition.tsx'], (text) => /<DeviceUpdateStatusIcon\b|aria-label='updating to'/.test(text)),
    [],
  );
});

test('panels are drawn by Panel, not as cards of their own', () => {
  // no panels: the CLI login, the welcome banner and the fleet tiles
  const others = ['dashboards/cliLogin/index.tsx', 'dashboards/main/banner.tsx', 'dashboards/main/fleets.tsx'];
  assert.deepEqual(
    offenders(['ui/Panel.tsx', ...others], (text) => /<Card\b|CloseFullscreenIcon/.test(text)),
    [],
  );
});

/** Labels of the columns of every Datagrid in a file, in order (also those inside conditions). */
const datagridColumns = (path: string, text: string): string[][] => {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const grids: string[][] = [];
  const collect = (node: ts.Node, labels: string[]): void => {
    if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) {
      return ts.forEachChild(node, (child) => collect(child, labels));
    }
    const { attributes } = ts.isJsxElement(node) ? node.openingElement : node;
    const label = attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === 'label');
    const value = label && ts.isJsxAttribute(label) ? label.initializer : undefined;
    if (value && ts.isStringLiteral(value)) labels.push(value.text);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'Datagrid') {
      const labels: string[] = [];
      node.children.forEach((child) => collect(child, labels));
      grids.push(labels);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return grids;
};

test('lists start with the name, then fleet, device, service, release and value', () => {
  const order = [
    'Name',
    'Fleet',
    'Device',
    'Service',
    'Release Rev.',
    'Value',
    'Fleet Value',
    'Device Value',
    'Overrides',
  ];
  const wrong = files.flatMap(({ path, text }) =>
    datagridColumns(path, text)
      .filter((labels) => {
        const known = labels.filter((label) => order.includes(label));
        const sorted = [...known].sort((a, b) => order.indexOf(a) - order.indexOf(b));
        return labels.indexOf('Name') > 0 || known.join() !== sorted.join();
      })
      .map((labels) => `${path}: ${labels.join(', ')}`),
  );
  assert.deepEqual(wrong, []);
});
