import { createHash } from "node:crypto";
import { mkdir, readdir, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { createLogger } from "~/lib/logger";

const log = createLogger("ipx-cache");

export type IpxCacheMeta = {
  contentType: string;
  etag: string;
  expiresAt: number;
};

export type IpxCacheHit = {
  filePath: string;
  contentType: string;
  etag: string;
};

export type IpxProducerResult =
  | {
      kind: "ok";
      bytes: Uint8Array;
      contentType: string;
      etag: string;
    }
  | {
      kind: "passthrough";
      status: number;
      headers: Record<string, string>;
      body: Uint8Array;
    };

export type IpxDiskCache = {
  get: (key: string) => Promise<IpxCacheHit | null>;
  set: (
    key: string,
    bytes: Uint8Array,
    meta: { contentType: string; etag: string },
  ) => Promise<void>;
  getOrCreate: (
    key: string,
    produce: () => Promise<IpxProducerResult>,
  ) => Promise<
    | { status: "hit"; hit: IpxCacheHit }
    | { status: "miss"; result: IpxProducerResult }
  >;
  prune: () => Promise<void>;
};

function normalizeWeakEtag(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith("W/") ? trimmed.slice(2).trim() : trimmed;
}

/** RFC 9110 weak ETag comparison supporting `*`, lists, and `W/` prefixes. */
export function matchesIfNoneMatch(
  ifNoneMatch: string | null,
  etag: string,
): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === "*") return true;
  const target = normalizeWeakEtag(etag);
  return trimmed
    .split(",")
    .some((candidate) => normalizeWeakEtag(candidate) === target);
}

export function createIpxDiskCache(options: {
  cacheDir: string;
  maxAgeMs: number;
  maxBytes?: number;
  maxEntries?: number;
  pruneIntervalWrites?: number;
  now?: () => number;
}): IpxDiskCache {
  const {
    cacheDir,
    maxAgeMs,
    maxBytes = 100 * 1024 * 1024, // 100 MiB
    maxEntries = 2000,
    pruneIntervalWrites = 50,
  } = options;
  const now = options.now ?? (() => Date.now());
  const inFlight = new Map<string, Promise<IpxProducerResult>>();
  let dirReady: Promise<void> | null = null;
  let writesSincePrune = 0;
  let pruning: Promise<void> | null = null;

  const ensureDir = () => {
    if (!dirReady) {
      dirReady = mkdir(cacheDir, { recursive: true })
        .then(() => undefined)
        .catch((err) => {
          dirReady = null;
          throw err;
        });
    }
    return dirReady;
  };

  const hashKey = (key: string) =>
    createHash("sha256").update(key).digest("hex");

  const pathsFor = (key: string) => {
    const hash = hashKey(key);
    return {
      dataPath: path.join(cacheDir, `${hash}.bin`),
      metaPath: path.join(cacheDir, `${hash}.json`),
    };
  };

  const get = async (key: string): Promise<IpxCacheHit | null> => {
    const { dataPath, metaPath } = pathsFor(key);
    const metaFile = Bun.file(metaPath);
    if (!(await metaFile.exists())) return null;

    let meta: IpxCacheMeta;
    try {
      meta = (await metaFile.json()) as IpxCacheMeta;
    } catch {
      return null;
    }

    if (
      !meta ||
      typeof meta.expiresAt !== "number" ||
      typeof meta.contentType !== "string" ||
      typeof meta.etag !== "string" ||
      now() >= meta.expiresAt
    ) {
      return null;
    }

    if (!(await Bun.file(dataPath).exists())) return null;

    return {
      filePath: dataPath,
      contentType: meta.contentType,
      etag: meta.etag,
    };
  };

  const prune = async (): Promise<void> => {
    if (pruning) return pruning;
    pruning = (async () => {
      let names: string[];
      try {
        names = await readdir(cacheDir);
      } catch {
        return;
      }

      const currentTime = now();
      const staleTmpCutoff = currentTime - 5 * 60_000;
      const entries: {
        hash: string;
        size: number;
        mtimeMs: number;
      }[] = [];

      for (const name of names) {
        const fullPath = path.join(cacheDir, name);
        if (name.endsWith(".tmp")) {
          const info = await stat(fullPath).catch(() => null);
          if (info && info.mtimeMs < staleTmpCutoff) {
            await unlink(fullPath).catch(() => undefined);
          }
          continue;
        }
        if (!name.endsWith(".json")) continue;

        const hash = name.slice(0, -".json".length);
        const dataPath = path.join(cacheDir, `${hash}.bin`);

        let expired = false;
        try {
          const meta = (await Bun.file(fullPath).json()) as IpxCacheMeta;
          if (!meta || typeof meta.expiresAt !== "number") {
            expired = true;
          } else if (currentTime >= meta.expiresAt) {
            expired = true;
          }
        } catch {
          expired = true;
        }

        const dataStat = await stat(dataPath).catch(() => null);
        if (expired || !dataStat) {
          await Promise.all([
            unlink(fullPath).catch(() => undefined),
            unlink(dataPath).catch(() => undefined),
          ]);
          continue;
        }

        entries.push({
          hash,
          size: dataStat.size,
          mtimeMs: dataStat.mtimeMs,
        });
      }

      let totalBytes = entries.reduce((sum, e) => sum + e.size, 0);
      if (entries.length <= maxEntries && totalBytes <= maxBytes) return;

      // Evict oldest entries first until within both limits.
      entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
      let remaining = entries.length;
      for (const entry of entries) {
        if (remaining <= maxEntries && totalBytes <= maxBytes) break;
        await Promise.all([
          unlink(path.join(cacheDir, `${entry.hash}.bin`)).catch(
            () => undefined,
          ),
          unlink(path.join(cacheDir, `${entry.hash}.json`)).catch(
            () => undefined,
          ),
        ]);
        totalBytes -= entry.size;
        remaining--;
      }
    })().finally(() => {
      pruning = null;
    });
    return pruning;
  };

  const set = async (
    key: string,
    bytes: Uint8Array,
    meta: { contentType: string; etag: string },
  ): Promise<void> => {
    try {
      await ensureDir();
      const { dataPath, metaPath } = pathsFor(key);
      const suffix = `.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      const tmpData = `${dataPath}${suffix}`;
      const tmpMeta = `${metaPath}${suffix}`;
      const record: IpxCacheMeta = {
        contentType: meta.contentType,
        etag: meta.etag,
        expiresAt: now() + maxAgeMs,
      };
      await Bun.write(tmpData, bytes);
      await rename(tmpData, dataPath);
      await Bun.write(tmpMeta, JSON.stringify(record));
      await rename(tmpMeta, metaPath);

      writesSincePrune++;
      if (writesSincePrune >= pruneIntervalWrites) {
        writesSincePrune = 0;
        void prune();
      }
    } catch (error) {
      log.warn("failed to write ipx disk cache entry", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const getOrCreate: IpxDiskCache["getOrCreate"] = async (key, produce) => {
    const existing = await get(key);
    if (existing) return { status: "hit", hit: existing };

    let pending = inFlight.get(key);
    if (!pending) {
      pending = (async () => {
        const result = await produce();
        if (result.kind === "ok") {
          await set(key, result.bytes, {
            contentType: result.contentType,
            etag: result.etag,
          });
        }
        return result;
      })().finally(() => {
        inFlight.delete(key);
      });
      inFlight.set(key, pending);
    }

    const result = await pending;
    return { status: "miss", result };
  };

  return { get, set, getOrCreate, prune };
}
