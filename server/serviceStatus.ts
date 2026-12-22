// Whether the services of openBalena answer, for the dashboard. Checked from this server, which
// reaches them inside the cluster; the browser gets their names and states, never their addresses.

import { connect } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import type { ServiceStatus } from '../src/types/serviceStatus';

export interface ServiceCheck {
  name: string;
  url: URL;
}

const TIMEOUT_MS = 5000;
const CACHE_MS = 10_000;
const RETRY_AFTER_MS = 500;

/** `OPEN_BALENA_SERVICE_CHECKS`: more services, as "Name=url,Name=url" with http(s):// or tcp:// URLs. */
export const parseServiceChecks = (value: string | undefined): ServiceCheck[] =>
  (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      const at = entry.indexOf('=');
      const name = entry.slice(0, Math.max(at, 0)).trim();
      const url = URL.parse(entry.slice(at + 1).trim());
      if (name && url && ['http:', 'https:', 'tcp:'].includes(url.protocol)) return [{ name, url }];
      console.warn(
        `OPEN_BALENA_SERVICE_CHECKS: ignored an entry${name ? ` (${name})` : ''} without a valid name or URL`,
      );
      return [];
    });

/** The services this server works with anyway, and the configured ones. */
export const serviceChecks = (env: NodeJS.ProcessEnv = process.env): ServiceCheck[] => {
  const known: Array<[name: string, address: string | undefined, path?: string]> = [
    ['API', env.REACT_APP_OPEN_BALENA_API_URL, '/ping'],
    // a query, so that the answer needs the database and not only PostgREST
    ['Database', env.OPEN_BALENA_POSTGREST_URL, '/application?select=id&limit=1'],
    ['Registry', env.OPEN_BALENA_OS_REGISTRY_HOST && `https://${env.OPEN_BALENA_OS_REGISTRY_HOST}`, '/v2/'],
    ['S3', env.OPEN_BALENA_S3_URL, '/'],
    ['VPN tunnel', env.OPEN_BALENA_TUNNEL_URL?.replace(/^https?:/, 'tcp:')],
  ];
  return [
    ...known.flatMap(([name, address, path]) => {
      const url = address ? URL.parse(`${address.replace(/\/+$/, '')}${path ?? ''}`) : null;
      return url ? [{ name, url }] : [];
    }),
    ...parseServiceChecks(env.OPEN_BALENA_SERVICE_CHECKS),
  ];
};

const connects = ({ hostname, port }: URL): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host: hostname.replace(/^\[|\]$/g, ''), port: Number(port) });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(TIMEOUT_MS, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });

/** The status of the answer, or undefined without one. */
const answerStatus = async (url: URL, authorization?: string): Promise<number | undefined> => {
  try {
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: authorization ? { Authorization: authorization } : {},
    });
    await response.body?.cancel();
    return response.status;
  } catch {
    return undefined;
  }
};

export const checkService = async ({ name, url }: ServiceCheck, authorization?: string): Promise<ServiceStatus> => {
  let start = performance.now();
  const result = (ok: boolean): ServiceStatus => ({ name, ok, ms: Math.round(performance.now() - start) });
  if (url.protocol === 'tcp:') return result(await connects(url));

  let status = await answerStatus(url, authorization);
  if (status !== undefined && status >= 500) {
    // PostgREST answers the first request after a long pause with 503 and then connects to the database again
    await sleep(RETRY_AFTER_MS);
    start = performance.now();
    status = await answerStatus(url, authorization);
  }
  // any answer but a server error counts: the registry and S3 refuse requests without a login
  return result(status !== undefined && status < 500);
};

/** All checks at once; the result is kept shortly, so that many open dashboards do not add up. */
export const createServiceStatusReader = (checks: () => ServiceCheck[] = serviceChecks) => {
  let cached: { at: number; result: Promise<ServiceStatus[]> } | undefined;
  return (authorization: string): Promise<ServiceStatus[]> => {
    if (!cached || Date.now() - cached.at > CACHE_MS) {
      cached = {
        at: Date.now(),
        // only the database needs the user's token
        result: Promise.all(
          checks().map((check) => checkService(check, check.name === 'Database' ? authorization : undefined)),
        ),
      };
    }
    return cached.result;
  };
};
