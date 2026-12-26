import type { DeviceHosts } from '../remoteAccess';
import { readStatus, reboot, startCommand, updateSupervisor } from './device';
import { deviceTypeApi } from './deviceType';
import { MigrationManager } from './manager';

const CHECK_INTERVAL_MS = 10_000;

/** Runs the migrations while the server runs. They are only in memory: the devices themselves know how far they are. */
export class MigrationService {
  readonly manager: MigrationManager;
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(readonly hosts: DeviceHosts) {
    this.manager = new MigrationManager(
      {
        status: (identity, uuid) => hosts.connect(identity, uuid, readStatus),
        start: (identity, uuid, command) => hosts.connect(identity, uuid, (client) => startCommand(client, command)),
        reboot: (identity, uuid) => hosts.connect(identity, uuid, reboot),
        updateSupervisor: (identity, uuid) => hosts.connect(identity, uuid, updateSupervisor),
      },
      deviceTypeApi,
      (identity, uuid) => hosts.authorize(identity, uuid),
    );
  }

  start(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.manager
        .run()
        .catch((error) => console.error('Unable to check the migrations:', error))
        .finally(() => this.start());
    }, CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
