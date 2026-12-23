import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import english from 'ra-language-english';
import { messageLogOperators, timestampLogOperators } from '../lib/deviceLogFilters';
import { operatorLabels } from '../lib/genericFilter';
import { languageFromCookie, translate, tParts } from '.';
import { german } from './german';
import { germanReactAdmin } from './germanReactAdmin';

const SOURCE = path.join(__dirname, '..');

// Texts that reach t() in a variable, so that the scan below cannot see them.
const FROM_VARIABLES = [
  // getDeviceOverallState
  ...['Operational', 'Updating', 'Disconnected', 'Reduced functionality', 'Configuring', 'Post Provisioning'],
  ...['Update failed', 'OS update failed', 'Unknown'],
  // the attention list of the status page
  ...['Not on the target release', 'Undervoltage'],
  // states of containers and services
  ...['Running', 'Downloading', 'Downloaded', 'Installing', 'Installed', 'Starting', 'Restarting', 'Stopping'],
  ...['Stopped', 'Exited', 'Idle', 'Paused', 'Dead', 'Created', 'Removing', 'Handing over', 'Awaiting handover'],
  // the synchronization of the balenaOS catalog
  ...['Discovering catalog', 'Refreshing API device-type metadata', 'Synchronizing catalog', 'Complete', 'Failed'],
  'Synchronizing Supervisor release',
  // columns that are only in lists built from the records
  // the servers on the status page
  'Database',
  // terminal sessions and builds
  ...['disconnected', 'connecting', 'connected', 'running', 'pending', 'unknown'],
  // labels that react-admin makes of the name of a field
  'App name',
  'Uuid',
  'Depends on-application',
  'Is for-device type',
  'Application type',
  'Is of-device type',
  'Is managed by-device',
  'Belongs to-application',
  'Is of-cpu architecture',
  'Belongs to-device family',
  'Is manufactured by-device manufacturer',
  'Device actor',
  'Fleet actor',
  'Application',
  'Handle',
  'Username',
  'Email',
  'Password',
  'New password',
  'Release image',
  'Tag key',
  'Container',
  'Enabled',
  'Created at',
  'Device type',
  'Service name',
  // the breadcrumbs' menus
  ...['fleet', 'device', 'release'],
  // the stages of a host OS update, as the device reports them
  ...['preparing os update', 'running os update', 'patching supervisor update', 'running supervisor update'],
  'os update failed',
  // elapsed time
  ...['day', 'hour', 'minute', 'second'].flatMap((unit) => [`%{count} ${unit}`, `%{count} ${unit}s`]),
  ...['Recent', 'Suggestions', 'Heartbeat', 'VPN'],
  ...Object.values(operatorLabels).filter((label) => /[a-z]/.test(label)),
  ...messageLogOperators,
  ...timestampLogOperators,
];

const TEXT_ARGUMENTS: Record<string, number[]> = { t: [0], tn: [1, 2], tParts: [0], richText: [0] };
const LABELS = new Set(['label', 'menuLabel']);

/** The texts an expression can be: 'a', or both of `x ? 'a' : 'b'`. */
const textsOf = (node: ts.Node | undefined): string[] => {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isConditionalExpression(node)) return [...textsOf(node.whenTrue), ...textsOf(node.whenFalse)];
  if (ts.isParenthesizedExpression(node) || ts.isJsxExpression(node)) return textsOf(node.expression);
  return [];
};

const visitSources = (visit: (node: ts.Node, file: string) => void): void => {
  const files = (readdirSync(SOURCE, { recursive: true }) as string[]).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\./.test(file) && !file.startsWith(path.join('i18n', 'german')),
  );
  for (const file of files) {
    const source = ts.createSourceFile(
      file,
      readFileSync(path.join(SOURCE, file), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const walk = (node: ts.Node): void => {
      visit(node, file);
      ts.forEachChild(node, walk);
    };
    walk(source);
  }
};

const usedTexts = (): Map<string, string> => {
  const texts = new Map<string, string>();
  visitSources((node, file) => {
    const found: string[] = [];
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const { text: called } = node.expression;
      if (Object.prototype.hasOwnProperty.call(TEXT_ARGUMENTS, called)) {
        found.push(...TEXT_ARGUMENTS[called].flatMap((index) => textsOf(node.arguments[index])));
      }
    }
    // react-admin translates the labels of columns, inputs and resources itself
    if (ts.isJsxAttribute(node) && LABELS.has(node.name.getText())) found.push(...textsOf(node.initializer));
    if (ts.isPropertyAssignment(node) && LABELS.has(node.name.getText())) found.push(...textsOf(node.initializer));
    for (const text of found) if (/[A-Za-z]/.test(text)) texts.set(text, file);
  });
  for (const text of FROM_VARIABLES) if (!texts.has(text)) texts.set(text, 'FROM_VARIABLES');
  return texts;
};

const placeholders = (text: string) => [...new Set(text.match(/%\{\w+\}/g) ?? [])].sort();

test('every text has a German translation', () => {
  const missing = [...usedTexts()].filter(([text]) => !(text in german)).map(([text, file]) => `${file}: ${text}`);
  assert.deepEqual(missing, []);
});

test('no text stands in the elements without t()', () => {
  // names and commands that are the same in every language
  const names = ['balena_os', 'balena login', 'balena login --web', 'Dockerfile ·', 'Host OS', 'Supervisor'];
  names.push('ob-ui:', 'ob-api:');
  const found: string[] = [];
  visitSources((node, file) => {
    if (!ts.isJsxText(node)) return;
    const text = node.text.trim();
    if (/[A-Za-z]{2}/.test(text) && !names.includes(text)) found.push(`${file}: ${text}`);
  });
  assert.deepEqual(found, []);
});

test('the German catalog has no texts that are not used any more', () => {
  const used = usedTexts();
  assert.deepEqual(
    Object.keys(german).filter((text) => !used.has(text)),
    [],
  );
});

test('a translation has the placeholders of its text', () => {
  for (const [text, translated] of Object.entries(german)) {
    assert.deepEqual(placeholders(translated), placeholders(text), text);
  }
});

test("react-admin's own texts are translated completely", () => {
  const keysOf = (messages: object, prefix = ''): string[] =>
    Object.entries(messages).flatMap(([key, value]) =>
      typeof value === 'object' ? keysOf(value, `${prefix}${key}.`) : [`${prefix}${key}`],
    );
  assert.deepEqual(keysOf(germanReactAdmin).sort(), keysOf(english).sort());
});

test('the language comes from its cookie; without a known one it is English', () => {
  assert.equal(languageFromCookie('a=b; obui_language=de; c=d'), 'de');
  assert.equal(languageFromCookie('obui_language=en'), 'en');
  assert.equal(languageFromCookie('obui_language=constructor'), 'en');
  assert.equal(languageFromCookie('other_obui_language=de'), 'en');
  assert.equal(languageFromCookie(''), 'en');
});

test('values are inserted, also in a text without a translation', () => {
  assert.equal(translate('de', '%{count} devices', { count: 3 }), '3 Geräte');
  assert.equal(translate('en', '%{count} devices', { count: 3 }), '3 devices');
  assert.equal(translate('de', 'no such text: %{a} %{b}', { a: '$&' }), 'no such text: $& %{b}');
});

test('tParts splits a sentence at its elements', () => {
  const link = { to: '/x' };
  assert.deepEqual(tParts('%{name} set on %{owner}', { owner: link }, { name: 'A' }), ['A', ' set on ', link]);
});
