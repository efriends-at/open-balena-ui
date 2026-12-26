import express from 'express';
import dotenv from 'dotenv';
import { createServer } from 'node:http';
import { createApiRouter } from './routes/api';
import { createClientRouter } from './routes/clientHtml';
import { bootstrapGlobalAdminFromEnvironment } from './bootstrapGlobalAdmin';
import { createRemoteAccessBackend, type RemoteAccessBackend } from './remoteAccess';
import { attachUnavailableRemoteUpgrade } from './remoteAccess/unavailable';
import { rolloutService } from './rollouts';
import { MigrationService } from './migration64';
import { createTrustedProxyPolicy } from './remoteAccess/clientAddress';

dotenv.config();

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';
const CLIENT_DIR = 'dist/client';

const app = express();
app.set('trust proxy', createTrustedProxyPolicy(process.env.OPEN_BALENA_REMOTE_TRUSTED_PROXIES));
const server = createServer(app);
let remoteAccess: RemoteAccessBackend | undefined;

if (process.env.OPEN_BALENA_TUNNEL_URL) {
  try {
    remoteAccess = createRemoteAccessBackend();
    remoteAccess.attach(server);
  } catch (error) {
    console.error('Unable to configure built-in remote access:', error);
  }
}
if (!remoteAccess) {
  attachUnavailableRemoteUpgrade(server);
}
const migrations = remoteAccess && new MigrationService(remoteAccess.hosts);
app.use(createApiRouter(remoteAccess?.router, migrations));
app.use(createClientRouter({ clientDir: CLIENT_DIR, remoteAccessEnabled: Boolean(remoteAccess) }));

const start = async (): Promise<void> => {
  await bootstrapGlobalAdminFromEnvironment();
  server.listen(PORT, HOST, () => {
    console.log(`Running open-balena-ui on http://${HOST}:${PORT}`);
    rolloutService()?.start();
    migrations?.start();
  });
};

let stopping = false;
const shutdown = async (): Promise<void> => {
  if (stopping) return;
  stopping = true;
  migrations?.stop();
  await rolloutService()?.stop();
  await remoteAccess?.shutdown();
  await new Promise<void>((resolve) => server.close(() => resolve()));
};

process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());

start().catch((error) => {
  console.error('Unable to start open-balena-ui:', error);
  process.exitCode = 1;
});
