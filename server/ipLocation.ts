// Roughly where devices without a location are, from their public IP address. The addresses stay on this server: they
// are looked up in a copy of the free database "DB-IP City Lite" (CC BY 4.0, a new one every month), which is
// downloaded when it is first needed and kept in memory (over 100 MB). The answers are not stored.

import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { isIP } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { Reader, type CityResponse } from 'mmdb-lib';
import type { IpLocation, IpLocations } from '../src/types/ipLocation';

const DOWNLOAD_URL = 'https://download.db-ip.com/free';
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
const CHECK_MS = 60 * 60_000;

/** The database has no accuracy. A town is usually the right area, a region (province) only roughly. */
const TOWN_RADIUS_KM = 25;
const REGION_RADIUS_KM = 100;

/** undefined if only the country is known: its center says nothing about a device */
export const toIpLocation = (entry: CityResponse | null | undefined): IpLocation | undefined => {
  const { latitude, longitude } = entry?.location ?? {};
  const town = entry?.city?.names.en;
  const region = entry?.subdivisions?.[0]?.names.en;
  const place = town || region;
  if (latitude == null || longitude == null || !place) return undefined;
  return { latitude, longitude, radiusKm: town ? TOWN_RADIUS_KM : REGION_RADIUS_KM, place };
};

const fileName = (date: Date) => `dbip-city-lite-${date.toISOString().slice(0, 7)}.mmdb`;

/** This month's database, and the last month's while this one is not published yet. */
export const databaseFiles = (now: Date): string[] => [
  fileName(now),
  fileName(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))),
];

interface Options {
  directory: string;
  fetch?: typeof fetch;
  now?: () => Date;
  open?: (file: string) => Promise<Lookup>;
}

type Lookup = (address: string) => CityResponse | null;

const openDatabase = async (file: string): Promise<Lookup> => {
  const reader = new Reader<CityResponse>(await fs.readFile(file));
  return (address) => reader.get(address);
};

export class IpLocator {
  private readonly fetch: typeof fetch;
  private readonly now: () => Date;
  private readonly open: NonNullable<Options['open']>;
  private database: { name: string; lookup: Lookup } | undefined;
  private checkedAt = Number.NEGATIVE_INFINITY;
  private updating: Promise<void> | undefined;

  constructor(private readonly options: Options) {
    this.fetch = options.fetch ?? fetch;
    this.now = options.now ?? (() => new Date());
    this.open = options.open ?? openDatabase;
  }

  /** What is known now: nothing until the first download is done (it goes on in the background). */
  locate(addresses: string[]): IpLocations {
    this.startUpdate();
    const { database } = this;
    if (!database) return {};
    return Object.fromEntries(
      [...new Set(addresses)].flatMap((address) => {
        const location = isIP(address) ? toIpLocation(database.lookup(address)) : undefined;
        return location ? [[address, location]] : [];
      }),
    );
  }

  /** For tests: the running download, if any. */
  settled = async () => this.updating;

  private startUpdate() {
    if (this.updating || this.now().getTime() - this.checkedAt < CHECK_MS) return;
    this.checkedAt = this.now().getTime();
    this.updating = this.update()
      .catch((error) => console.error('Could not update the IP location database:', error))
      .finally(() => {
        this.updating = undefined;
      });
  }

  private async update() {
    const { directory } = this.options;
    await fs.mkdir(directory, { recursive: true });
    for (const name of databaseFiles(this.now())) {
      if (this.database?.name === name) return;
      const file = path.join(directory, name);
      const present = await fs.access(file).then(
        () => true,
        () => false,
      );
      if (!present && !(await this.download(name, file))) continue;
      // not two of them in memory
      this.database = undefined;
      this.database = { name, lookup: await this.open(file) };
      await this.removeOthers(name);
      return;
    }
    throw new Error('no database is published for this or the last month');
  }

  /** false if there is no such database (yet) */
  private async download(name: string, file: string): Promise<boolean> {
    const response = await this.fetch(`${DOWNLOAD_URL}/${name}.gz`, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (response.status === 404) {
      await response.body?.cancel();
      return false;
    }
    if (!response.ok || !response.body) throw new Error(`the download answered with HTTP ${response.status}`);
    const partial = `${file}.${process.pid}.part`;
    try {
      await pipeline(Readable.fromWeb(response.body as any), createGunzip(), createWriteStream(partial));
      await fs.rename(partial, file);
    } finally {
      await fs.rm(partial, { force: true });
    }
    return true;
  }

  private async removeOthers(name: string) {
    for (const other of await fs.readdir(this.options.directory)) {
      if (other !== name && /^dbip-city-lite-\d{4}-\d{2}\.mmdb$/.test(other))
        await fs.rm(path.join(this.options.directory, other), { force: true });
    }
  }
}

/** undefined unless switched on: it downloads from db-ip.com */
export const ipLocatorFromEnvironment = (env: NodeJS.ProcessEnv = process.env): IpLocator | undefined =>
  env.OPEN_BALENA_IP_LOCATION_ENABLED === 'true'
    ? new IpLocator({
        directory: env.OPEN_BALENA_IP_LOCATION_CACHE_DIR || path.join(os.tmpdir(), 'open-balena-ui-ip-location'),
      })
    : undefined;
