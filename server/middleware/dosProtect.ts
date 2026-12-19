import type { RequestHandler } from 'express';
import rateLimit, { MemoryStore } from 'express-rate-limit';
import slowDown from 'express-slow-down';
import { authenticatedRequestSucceeded, createAuthenticationRateKey } from './authenticationRateLimit';

const WINDOW_MS = 5 * 60 * 1000;

interface RateKeyLocals {
  rateLimitKey?: string;
}

const authenticationRateKey = createAuthenticationRateKey();
// remembers the key the limiters counted the request under, so that a cancelled request can give its hit back
const keyGenerator: typeof authenticationRateKey = async (req, res) => {
  const key = await authenticationRateKey(req, res);
  (res.locals as RateKeyLocals).rateLimitKey = key;
  return key;
};

const rateStore = new MemoryStore();
const speedStore = new MemoryStore();

const rateLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: 100,
  skipSuccessfulRequests: true,
  requestWasSuccessful: authenticatedRequestSucceeded,
  keyGenerator,
  store: rateStore,
});

const speedLimiter = slowDown({
  windowMs: WINDOW_MS,
  delayAfter: 25,
  delayMs: (hits: number) => (hits - 25) * 100,
  skipSuccessfulRequests: true,
  requestWasSuccessful: authenticatedRequestSucceeded,
  keyGenerator,
  store: speedStore,
});

/**
 * The limiters count every request that does not end in an authenticated success, and a request
 * the browser cancels (it moved on to another page) never ends at all. Those are not failed logins:
 * counted, quick navigation first slowed every answer down by seconds and then locked the user out
 * with "Too Many Requests". A cancelled request hands its hit back.
 */
const forgiveCancelledRequests: RequestHandler = (_req, res, next) => {
  res.once('close', () => {
    const key = (res.locals as RateKeyLocals).rateLimitKey;
    if (res.writableEnded || key === undefined) return;
    void Promise.all([rateStore.decrement(key), speedStore.decrement(key)]).catch(() => undefined);
  });
  next();
};

const dosProtect: RequestHandler[] = [forgiveCancelledRequests, rateLimiter, speedLimiter];

export default dosProtect;
