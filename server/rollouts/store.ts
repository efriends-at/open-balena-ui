import type { Rollout, RolloutSummary } from '../../src/types/rollout';

/** JSON documents by key. */
export interface DocumentStore {
  read<T>(key: string): Promise<T | undefined>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
}

const HISTORY_LENGTH = 50;
const activePrefix = 'rollouts/active/';
const activeKey = (fleetId: number): string => `${activePrefix}${fleetId}.json`;
const historyKey = (fleetId: number, id: string): string => `rollouts/history/${fleetId}/${id}.json`;
const indexKey = (fleetId: number): string => `rollouts/history/${fleetId}/index.json`;

/** The running rollout of each fleet (at most one) and the finished ones. */
export class RolloutStore {
  constructor(private readonly documents: DocumentStore) {}

  active(fleetId: number): Promise<Rollout | undefined> {
    return this.documents.read<Rollout>(activeKey(fleetId));
  }

  async activeFleetIds(): Promise<number[]> {
    const keys = await this.documents.keys(activePrefix);
    return keys.map((key) => Number(key.slice(activePrefix.length).replace(/\.json$/, ''))).filter(Number.isInteger);
  }

  save(rollout: Rollout): Promise<void> {
    return this.documents.write(activeKey(rollout.fleetId), rollout);
  }

  async history(fleetId: number): Promise<RolloutSummary[]> {
    return (await this.documents.read<RolloutSummary[]>(indexKey(fleetId))) ?? [];
  }

  finished(fleetId: number, id: string): Promise<Rollout | undefined> {
    return this.documents.read<Rollout>(historyKey(fleetId, id));
  }

  /** Can be repeated after an interruption: the active document goes last. */
  async archive(rollout: Rollout, summary: RolloutSummary): Promise<void> {
    await this.documents.write(historyKey(rollout.fleetId, rollout.id), rollout);
    const others = (await this.history(rollout.fleetId)).filter(({ id }) => id !== rollout.id);
    await this.documents.write(indexKey(rollout.fleetId), [summary, ...others].slice(0, HISTORY_LENGTH));
    await this.documents.remove(activeKey(rollout.fleetId));
  }
}

const isMissing = (error: unknown): boolean => (error as { name?: string })?.name === 'NoSuchKey';

/** The documents as objects of an S3 bucket. The client is loaded on first use: it needs its settings. */
export const s3Documents = (bucket: string): DocumentStore => {
  const s3 = async () => (await import('../util/s3/client')).default;
  const commands = () => import('@aws-sdk/client-s3');
  return {
    read: async <T>(key: string) => {
      const { GetObjectCommand } = await commands();
      try {
        const { Body } = await (await s3()).send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return JSON.parse(await Body!.transformToString()) as T;
      } catch (error) {
        if (isMissing(error)) return undefined;
        throw error;
      }
    },
    write: async (key, value) => {
      const { PutObjectCommand } = await commands();
      await (
        await s3()
      ).send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: JSON.stringify(value),
          ContentType: 'application/json',
        }),
      );
    },
    remove: async (key) => {
      const { DeleteObjectCommand } = await commands();
      await (await s3()).send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    keys: async (prefix) => (await import('../util/s3')).listObjectKeys(bucket, prefix),
  };
};
