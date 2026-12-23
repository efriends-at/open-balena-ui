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

test('lists of partial records go through usePartialList (they would open the edit forms empty)', () => {
  const calls = files.flatMap(({ path, text }) =>
    [...text.matchAll(/\buseGet(?:List|InfiniteList|ManyReference)\b[^(;]*\(/g)].flatMap((match) => {
      let end = match.index + match[0].length;
      for (let depth = 1; depth > 0 && end < text.length; end++)
        depth += text[end] === '(' ? 1 : text[end] === ')' ? -1 : 0;
      return text.slice(match.index, end).includes('select@') ? [path] : [];
    }),
  );
  assert.deepEqual(calls, ['ui/usePartialList.ts']);
});

test('the shown assignments are the form value, not a copy that can be outdated', () => {
  const managers = files.filter(({ text }) => /<GenericTransferList\b/.test(text));
  assert.ok(managers.length >= 3);
  assert.deepEqual(
    managers.filter(({ text }) => !text.includes('useAssignedIds(') || text.includes('useState<Identifier[]>')),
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
  // no panel: the CLI login
  const others = ['dashboards/cliLogin/index.tsx'];
  assert.deepEqual(
    offenders(['ui/Panel.tsx', ...others], (text) => /<Card\b|CloseFullscreenIcon/.test(text)),
    [],
  );
});

test('the space around and between the blocks of a page is PAGE_GAP, not a value of its own', () => {
  assert.deepEqual(
    offenders([], (text) => /'(7\.5|15)px'/.test(text)),
    [],
  );
  assert.deepEqual(
    offenders(['ui/DetailTabs.tsx'], (text) => /<TabbedShowLayout\s|<TabbedShowLayout>/.test(text)),
    [],
  );
});

interface GridColumn {
  label?: string;
  /** what a click on the header sorts by, as written in the code */
  sort?: string;
}

/** The columns of every Datagrid in a file, in order (also those inside conditions). */
const datagridColumns = (path: string, text: string): GridColumn[][] => {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const grids: GridColumn[][] = [];
  const isJsx = (node: ts.Node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);
  const opening = (node: ts.Node) => (ts.isJsxElement(node) ? node.openingElement : (node as ts.JsxSelfClosingElement));
  const attribute = (node: ts.Node, name: string): string | undefined => {
    const found = opening(node).attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === name);
    const value = found && ts.isJsxAttribute(found) ? found.initializer : undefined;
    return value && ts.isStringLiteral(value) ? value.text : value?.getText();
  };
  // a reference column sorts by the field it shows, through its references (referenceSortPath in ui/ListColumns)
  const sortOf = (node: ts.Node): string | undefined => {
    const [sortBy, source] = [attribute(node, 'sortBy'), attribute(node, 'source')];
    const shown = ts.isJsxElement(node) ? node.children.find(isJsx) : undefined;
    if (sortBy || !shown || opening(node).tagName.getText() !== 'ReferenceField') return sortBy ?? source;
    return [source, sortOf(shown)].filter(Boolean).join('/');
  };
  const collect = (node: ts.Node, columns: GridColumn[]): void => {
    if (!isJsx(node)) return ts.forEachChild(node, (child) => collect(child, columns));
    columns.push({
      label: attribute(node, 'label'),
      sort: attribute(node, 'sortable') === '{false}' ? undefined : sortOf(node),
    });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'Datagrid') {
      const columns: GridColumn[] = [];
      node.children.forEach((child) => collect(child, columns));
      grids.push(columns);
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
      .map((columns) => columns.flatMap(({ label }) => label ?? []))
      .filter((labels) => {
        const known = labels.filter((label) => order.includes(label));
        const sorted = [...known].sort((a, b) => order.indexOf(a) - order.indexOf(b));
        return labels.indexOf('Name') > 0 || known.join() !== sorted.join();
      })
      .map((labels) => `${path}: ${labels.join(', ')}`),
  );
  assert.deepEqual(wrong, []);
});

test('no two columns of a list sort by the same field (both headers would show the arrow)', () => {
  const wrong = files.flatMap(({ path, text }) =>
    datagridColumns(path, text).flatMap((columns) => {
      const sorts = columns.flatMap(({ sort }) => sort ?? []);
      return sorts.filter((sort, index) => sorts.indexOf(sort) !== index).map((sort) => `${path}: ${sort}`);
    }),
  );
  assert.deepEqual(wrong, []);
});

test("the device list's Status column is about the shown status, not about the VPN connection", () => {
  const device = files.find(({ path }) => path === join('components', 'device.tsx'))!;
  const sorts = datagridColumns(device.path, device.text)
    .flat()
    .filter(({ label }) => label === 'Status')
    .map(({ sort }) => sort);
  assert.deepEqual(sorts, ['overall status']);
});
