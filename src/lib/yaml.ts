// Minimal YAML writer for showing JSON documents (a release's docker-compose composition) the way
// they were written. Covers what JSON can hold: objects, arrays, strings, numbers, booleans, null.

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const RESERVED = /^(true|false|yes|no|on|off|null|~)$/i;
// no spaces, so `: ` and ` #` cannot occur; a trailing ':' would read as a key
const PLAIN = /^[A-Za-z_/.$][A-Za-z0-9_./=@+$:-]*$/;

const pad = (n: number): string => ' '.repeat(n);

const quote = (value: string): string => `'${value.replace(/'/g, "''")}'`;

/** A string as a YAML scalar: plain when that reads back as the same string, single-quoted otherwise. */
export const yamlString = (value: string): string =>
  PLAIN.test(value) && !value.endsWith(':') && !RESERVED.test(value) ? value : quote(value);

const isObject = (value: unknown): value is Record<string, Json> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isNested = (value: unknown): boolean =>
  Array.isArray(value) ? value.length > 0 : isObject(value) && Object.keys(value).length > 0;

const scalar = (value: unknown, indent: number): string => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return '[]';
  if (isObject(value)) return '{}';
  const text = String(value);
  if (text.includes('\n')) {
    const body = text.replace(/\n$/, '').split('\n');
    return `|${text.endsWith('\n') ? '' : '-'}\n${body.map((line) => (line ? pad(indent) + line : '')).join('\n')}`;
  }
  return yamlString(text);
};

const render = (value: unknown, indent: number): string[] => {
  if (Array.isArray(value) && value.length > 0) {
    return value.flatMap((item) => {
      if (!isNested(item)) return [`${pad(indent)}- ${scalar(item, indent + 2)}`];
      const lines = render(item, indent + 2);
      return [`${pad(indent)}- ${lines[0].slice(indent + 2)}`, ...lines.slice(1)];
    });
  }
  if (isObject(value) && Object.keys(value).length > 0) {
    return Object.entries(value).flatMap(([key, item]) =>
      isNested(item)
        ? [`${pad(indent)}${yamlString(key)}:`, ...render(item, indent + 2)]
        : [`${pad(indent)}${yamlString(key)}: ${scalar(item, indent + 2)}`],
    );
  }
  return [pad(indent) + scalar(value, indent + 2)];
};

/** The value as a YAML document; a string holding JSON is parsed first. */
export const toYaml = (value: unknown): string => {
  let document = value;
  if (typeof value === 'string') {
    try {
      document = JSON.parse(value);
    } catch {
      return value;
    }
  }
  return `${render(document, 0).join('\n')}\n`;
};
