import assert from 'node:assert/strict';
import test from 'node:test';
import { allowedCliCallback, isTokenExpired, parseCliCallback } from './cliLogin';

// what balena CLI 25 opens: encodeURIComponent(callback) with '%' -> '%25'
const cliPath = (callback: string): string =>
  `/login/cli/${encodeURIComponent(callback).replace(/%/g, '%25')}`;

test('parses the path the balena CLI opens', () => {
  assert.equal(parseCliCallback(cliPath('http://127.0.0.1:59664/auth'))?.href, 'http://127.0.0.1:59664/auth');
  assert.equal(
    parseCliCallback('/login/cli/http%253A%252F%252F127.0.0.1%253A59664%252Fauth')?.href,
    'http://127.0.0.1:59664/auth',
  );
});

test('accepts a path the router already decoded once, or fully', () => {
  assert.equal(parseCliCallback('/login/cli/http%3A%2F%2F127.0.0.1%3A1234%2Fauth')?.port, '1234');
  assert.equal(parseCliCallback('/login/cli/http://localhost:1234/auth')?.hostname, 'localhost');
});

test('rejects callbacks that would send the token off the machine', () => {
  for (const callback of [
    'https://127.0.0.1:1234/auth',
    'http://evil.example/auth',
    'http://127.0.0.1.evil.example:1234/auth',
    'http://10.0.0.5:1234/auth',
    'http://user:pw@127.0.0.1:1234/auth',
    'http://127.0.0.1:1234/other',
    'http://127.0.0.1:1234/auth?x=1',
    'javascript:alert(1)',
    'not a url',
  ]) {
    assert.equal(parseCliCallback(cliPath(callback)), null, callback);
    assert.equal(allowedCliCallback(callback), null, callback);
  }
});

test('rejects other paths and broken escapes', () => {
  assert.equal(parseCliCallback('/login'), null);
  assert.equal(parseCliCallback('/login/cli/'), null);
  assert.equal(parseCliCallback('/x/login/cli/http%3A%2F%2F127.0.0.1%3A1%2Fauth'), null);
  assert.equal(parseCliCallback('/login/cli/%E0%A4%A'), null);
});

test('token expiry', () => {
  const now = 1_000_000_000_000;
  assert.equal(isTokenExpired(undefined, now), false);
  assert.equal(isTokenExpired(now / 1000 + 3600, now), false);
  assert.equal(isTokenExpired(now / 1000 + 30, now), true);
  assert.equal(isTokenExpired(now / 1000 - 1, now), true);
});
