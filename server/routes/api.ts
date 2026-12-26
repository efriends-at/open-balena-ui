import { Router } from 'express';
import registryImageRoutes from './registryImage';
import adminDatabaseRoutes from './adminDatabase';
import deviceUpdateRoutes from './deviceUpdates';
import balenaOsRoutes from './balenaOs';
import deviceTypeMetadataRoutes from './deviceTypeMetadata';
import fleetImageRoutes from './fleetImage';
import serviceStatusRoutes from './serviceStatus';
import ipLocationRoutes from './ipLocation';
import rolloutRoutes from './rollouts';
import { createMigrationRouter } from './migration64';
import type { MigrationService } from '../migration64';

export const createApiRouter = (remoteRouter?: Router, migrations?: MigrationService): Router => {
  const router = Router();
  if (remoteRouter) {
    router.use(remoteRouter);
  } else {
    router.all(/^\/remote(?:\/|$)/, (_req, res) => {
      res.status(503).json({ error: 'remote_access_unavailable', message: 'Remote access is not configured.' });
    });
  }
  router.use(deviceTypeMetadataRoutes);
  router.use(registryImageRoutes);
  router.use(adminDatabaseRoutes);
  router.use(deviceUpdateRoutes);
  router.use(balenaOsRoutes);
  router.use(fleetImageRoutes);
  router.use(serviceStatusRoutes);
  router.use(ipLocationRoutes);
  router.use(rolloutRoutes);
  router.use(createMigrationRouter(migrations));
  return router;
};
