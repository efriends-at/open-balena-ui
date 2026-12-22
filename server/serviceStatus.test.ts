import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';
import { checkService, createServiceStatusReader, parseServiceChecks, serviceChecks } from './serviceStatus';

/** Answers with the statuses in turn, and with the last one from then on. */
const listen = async (t: TestContext, ...statuses: number[]) => {
  const authorizations: Array<string | undefined> = [];
  const server = createServer((req, res) => {
    authorizations.push(req.headers.authorization);
    res.writeHead(statuses[Math.min(authorizations.length, statuses.length) - 1]).end('answer');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return { port: (server.address() as AddressInfo).port, authorizations };
};

test('the configured services are checked, and more from OPEN_BALENA_SERVICE_CHECKS', () => {
  const checks = serviceChecks({
    REACT_APP_OPEN_BALENA_API_URL: 'https://api.example.test/',
    OPEN_BALENA_TUNNEL_URL: 'http://vpn.example.test:3128',
    OPEN_BALENA_SERVICE_CHECKS: 'Delta=tcp://delta:80, Cache=http://cache/x?a=b',
  } as NodeJS.ProcessEnv);
  assert.deepEqual(
    checks.map(({ name, url }) => [name, url.href]),
    [
      ['API', 'https://api.example.test/ping'],
      ['VPN tunnel', 'tcp://vpn.example.test:3128'],
      ['Delta', 'tcp://delta:80'],
      ['Cache', 'http://cache/x?a=b'],
    ],
  );
});

test('entries without a name or a usable URL are ignored', (t) => {
  t.mock.method(console, 'warn', () => undefined);
  assert.deepEqual(parseServiceChecks('Delta, =http://a, B=file:///etc/passwd, C=nonsense'), []);
});

test('a refused request is an answer, a server error or a closed port is not', async (t) => {
  const refused = await listen(t, 401);
  const failing = await listen(t, 503);
  const closed = await listen(t, 200);
  const check = async (url: string) => (await checkService({ name: 'x', url: new URL(url) })).ok;
  assert.equal(await check(`http://127.0.0.1:${refused.port}/`), true);
  assert.equal(await check(`tcp://127.0.0.1:${refused.port}`), true);
  assert.equal(await check(`http://127.0.0.1:${failing.port}/`), false);
  assert.equal(await check('tcp://127.0.0.1:1'), false);
  assert.equal(await check(`http://127.0.0.1:${closed.port}/`), true);
});

test('a server error is checked once more, so a service that just reconnects counts as up', async (t) => {
  const reconnecting = await listen(t, 503, 200);
  const failing = await listen(t, 503, 503, 200);
  const check = async (port: number) =>
    (await checkService({ name: 'x', url: new URL(`http://127.0.0.1:${port}/`) }, 'Bearer a')).ok;
  assert.deepEqual(await Promise.all([check(reconnecting.port), check(failing.port)]), [true, false]);
  assert.deepEqual(reconnecting.authorizations, ['Bearer a', 'Bearer a']);
  assert.equal(failing.authorizations.length, 2);
});

test('only the database gets the login, and the result is shared for a while', async (t) => {
  const { port, authorizations } = await listen(t, 200);
  const url = new URL(`http://127.0.0.1:${port}/`);
  const read = createServiceStatusReader(() => [
    { name: 'Database', url },
    { name: 'S3', url },
  ]);
  const [first, second] = await Promise.all([read('Bearer a'), read('Bearer b')]);
  assert.equal(first, second);
  assert.deepEqual(
    first.map(({ name, ok }) => [name, ok]),
    [
      ['Database', true],
      ['S3', true],
    ],
  );
  assert.deepEqual(authorizations.sort(), ['Bearer a', undefined]);
});
