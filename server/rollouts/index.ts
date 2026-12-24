import { rolloutApi } from './api';
import { RolloutManager } from './manager';
import { RolloutStore, s3Documents } from './store';

const CHECK_INTERVAL_MS = 20_000;

/** Checks the running rollouts while the server runs. */
export class RolloutService {
  private timer?: NodeJS.Timeout;
  private checking: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(
    readonly manager: RolloutManager,
    private readonly intervalMs = CHECK_INTERVAL_MS,
  ) {}

  /** The first check waits too: during a deployment the server that is replaced still runs for a moment. */
  start(delayMs = 3 * this.intervalMs): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.checking = this.manager
        .check()
        .catch((error) => console.error('Unable to check the rollouts:', error))
        .finally(() => this.start(this.intervalMs));
    }, delayMs);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.checking;
  }
}

let service: RolloutService | undefined;

/** Undefined without its settings: rollouts go on without a signed-in user and need an api key of their own. */
export const rolloutService = (): RolloutService | undefined => {
  const apiKey = process.env.OPEN_BALENA_ROLLOUT_API_KEY?.trim();
  const bucket = process.env.OPEN_BALENA_ROLLOUT_BUCKET?.trim() || process.env.OPEN_BALENA_OS_METADATA_BUCKET?.trim();
  if (!apiKey || !bucket) return undefined;
  const seconds = Number(process.env.OPEN_BALENA_ROLLOUT_INTERVAL_SECONDS);
  service ??= new RolloutService(
    new RolloutManager(new RolloutStore(s3Documents(bucket)), rolloutApi(`Bearer ${apiKey}`)),
    seconds > 0 ? seconds * 1000 : undefined,
  );
  return service;
};
