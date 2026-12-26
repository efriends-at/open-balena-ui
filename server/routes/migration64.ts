import { json, Router, type RequestHandler } from 'express';
import type { MigrationAction } from '../../src/types/migration64';
import authorize, { type AuthorizedLocals } from '../middleware/authorize';
import dosProtect from '../middleware/dosProtect';
import type { MigrationService } from '../migration64';
import { MigrationError, type MigrationManager } from '../migration64/manager';
import type { RemoteIdentity } from '../remoteAccess/auth';
import { isDeviceUuid } from '../remoteAccess/validation';

const ACTIONS = new Set(['pause', 'continue', 'dismiss']);
const MAX_DEVICES = 250;

const deviceUuid = (value: unknown): string => {
  if (!isDeviceUuid(value)) throw new MigrationError('A valid device UUID is required.');
  return value;
};

/** The move of devices from 32-bit to 64-bit; without remote access there is no way to the devices. */
export const createMigrationRouter = (service?: MigrationService): Router => {
  const router = Router();

  const route =
    (
      handle: (manager: MigrationManager, identity: RemoteIdentity, input: Record<string, unknown>) => Promise<unknown>,
    ): RequestHandler =>
    async (req, res) => {
      try {
        if (!service) {
          res.status(503).json({ message: 'Remote access is not configured.' });
          return;
        }
        const identity = await service.hosts.identify(req, (res.locals as AuthorizedLocals).auth);
        res.json(await handle(service.manager, identity, (req.body ?? {}) as Record<string, unknown>));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'The migration request failed.';
        res.status(error instanceof MigrationError ? 400 : 502).json({ message });
      }
    };
  const guards = [...dosProtect, authorize, json()];

  router.get(
    '/migrations64',
    ...guards,
    route((manager, identity) => manager.list(identity)),
  );
  router.post(
    '/migrations64',
    ...guards,
    route(async (manager, identity, { deviceUuids, prepareOnly }) => {
      if (!Array.isArray(deviceUuids) || !deviceUuids.length || deviceUuids.length > MAX_DEVICES) {
        throw new MigrationError(`Choose 1 to ${MAX_DEVICES} devices.`);
      }
      const migrations = await manager.start(
        identity,
        [...new Set(deviceUuids.map(deviceUuid))],
        prepareOnly !== false,
      );
      // now, not at the next check
      void manager.run();
      return migrations;
    }),
  );
  router.post(
    '/migrations64/action',
    ...guards,
    route((manager, identity, { action }) => {
      if (!ACTIONS.has(String(action))) throw new MigrationError('Unknown action.');
      return manager.act(identity, action as MigrationAction);
    }),
  );
  router.post(
    '/migrations64/check',
    ...guards,
    route((manager, identity, input) => manager.check(identity, deviceUuid(input.deviceUuid))),
  );
  router.post(
    '/migrations64/device-type',
    ...guards,
    route((manager, identity, input) => manager.correctDeviceType(identity, deviceUuid(input.deviceUuid))),
  );
  return router;
};
