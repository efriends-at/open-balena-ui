import { json, Router, type RequestHandler } from 'express';
import type { JWTPayload } from 'jose';
import { buildAccessContext } from '../accessControl';
import authorize, { type AuthorizedLocals } from '../middleware/authorize';
import dosProtect from '../middleware/dosProtect';
import { rolloutService } from '../rollouts';
import { rolloutApi } from '../rollouts/api';
import { RolloutError, validSettings, type RolloutManager } from '../rollouts/manager';
import type { RolloutAction, RolloutDeviceFilter } from '../../src/types/rollout';
import { databaseReader } from './adminDatabase';

const router = Router();
router.use('/rollouts', json());

class AccessDeniedError extends Error {}

const ACTIONS = new Set(['pause', 'continue', 'cancel', 'finish', 'retry', 'settings']);
const STATES = new Set(['waiting', 'updating', 'done', 'failed', 'skipped', 'offline']);
const MAX_PER_PAGE = 500;

const positiveId = (value: unknown, name: string): number => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new RolloutError(`${name} must be a positive numeric ID.`);
  return id;
};

const page = (value: unknown, fallback: number, max: number): number => {
  const number = Number(value ?? fallback);
  if (!Number.isSafeInteger(number) || number < 1) throw new RolloutError('page and perPage must be positive numbers.');
  return Math.min(number, max);
};

/** The service works with its own api key: only who may change the fleet may see and control its rollouts. */
const requireFleetAccess = async (authorization: string, fleetId: number): Promise<void> => {
  if (!(await rolloutApi(authorization).canChangeFleet(fleetId))) {
    throw new AccessDeniedError('The fleet does not exist, or you may not change it.');
  }
};

const usernameOf = async (authorization: string, auth: JWTPayload): Promise<string> => {
  const { username, userId } = await buildAccessContext(auth, databaseReader(authorization));
  return username ?? `user ${userId}`;
};

/** A route about one fleet: checks the access and answers errors. */
const fleetRoute =
  (
    handle: (request: {
      manager: RolloutManager;
      fleetId: number;
      username: () => Promise<string>;
      input: Record<string, unknown>;
    }) => Promise<unknown>,
  ): RequestHandler =>
  async (req, res) => {
    try {
      const service = rolloutService();
      if (!service) {
        res.status(503).json({ message: 'Rollouts are not configured on this server.' });
        return;
      }
      const input = (req.method === 'GET' ? req.query : (req.body ?? {})) as Record<string, unknown>;
      const fleetId = positiveId(input.fleetId, 'fleetId');
      const authorization = req.headers.authorization!;
      await requireFleetAccess(authorization, fleetId);
      res.json(
        await handle({
          manager: service.manager,
          fleetId,
          input,
          username: () => usernameOf(authorization, (res.locals as AuthorizedLocals).auth),
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The rollout request failed.';
      const status = error instanceof AccessDeniedError ? 403 : error instanceof RolloutError ? 400 : 502;
      res.status(status).json({ message });
    }
  };

router.get('/rollouts', ...dosProtect, authorize, (req, res, next) => {
  if (!rolloutService()) {
    res.json({ enabled: false, active: null, history: [] });
    return;
  }
  void fleetRoute(({ manager, fleetId }) => manager.list(fleetId))(req, res, next);
});

router.get('/rollouts/active', ...dosProtect, authorize, async (req, res) => {
  const service = rolloutService();
  if (!service) {
    res.json({ enabled: false, rollouts: [] });
    return;
  }
  try {
    const user = rolloutApi(req.headers.authorization!);
    res.json({ enabled: true, rollouts: await service.manager.listActive((id) => user.canChangeFleet(id)) });
  } catch (error) {
    res.status(502).json({ message: error instanceof Error ? error.message : 'The rollouts could not be read.' });
  }
});

router.get(
  '/rollouts/plan',
  ...dosProtect,
  authorize,
  fleetRoute(({ manager, fleetId, input }) =>
    manager.plan(fleetId, positiveId(input.releaseId, 'releaseId'), input.includePinned === 'true'),
  ),
);

router.get(
  '/rollouts/devices',
  ...dosProtect,
  authorize,
  fleetRoute(({ manager, fleetId, input }) => {
    const state = input.state ? String(input.state) : undefined;
    if (state && !STATES.has(state)) throw new RolloutError('Unknown device state.');
    return manager.devices(fleetId, String(input.id), {
      state: state as RolloutDeviceFilter | undefined,
      page: page(input.page, 1, Number.MAX_SAFE_INTEGER),
      perPage: page(input.perPage, 25, MAX_PER_PAGE),
    });
  }),
);

router.post(
  '/rollouts',
  ...dosProtect,
  authorize,
  fleetRoute(async ({ manager, fleetId, username, input }) =>
    manager.start({
      fleetId,
      releaseId: positiveId(input.releaseId, 'releaseId'),
      includePinned: input.includePinned === true,
      settings: validSettings(input.settings),
      createdBy: await username(),
    }),
  ),
);

router.post(
  '/rollouts/action',
  ...dosProtect,
  authorize,
  fleetRoute(({ manager, fleetId, input }) => {
    const action = String(input.action);
    if (!ACTIONS.has(action)) throw new RolloutError('Unknown action.');
    return manager.act(fleetId, String(input.id), action as RolloutAction, {
      settings: input.settings,
      deviceIds: Array.isArray(input.deviceIds) ? input.deviceIds.map((id) => positiveId(id, 'deviceIds')) : undefined,
    });
  }),
);

export default router;
