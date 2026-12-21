import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createIpxDiskCache, matchesIfNoneMatch } from "./ipx-cache";

const tempDirs: string[] = [];

async function makeTempDir() {
  const dir = await mkdtemp(path.join(tmpdir(), "ipx-cache-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("matchesIfNoneMatch", () => {
  test("supports exact, weak, comma-separated, and wildcard matches", () => {
    expect(matchesIfNoneMatch('"abc"', '"abc"')).toBe(true);
    expect(matchesIfNoneMatch('W/"abc"', '"abc"')).toBe(true);
    expect(matchesIfNoneMatch('"abc"', 'W/"abc"')).toBe(true);
    expect(matchesIfNoneMatch('"x", W/"abc", "y"', '"abc"')).toBe(true);
    expect(matchesIfNoneMatch("*", '"abc"')).toBe(true);
    expect(matchesIfNoneMatch('"other"', '"abc"')).toBe(false);
    expect(matchesIfNoneMatch(null, '"abc"')).toBe(false);
  });
});

describe("createIpxDiskCache", () => {
  test("stores and retrieves exact binary bytes and metadata", async () => {
    const cacheDir = await makeTempDir();
    const cache = createIpxDiskCache({ cacheDir, maxAgeMs: 60_000 });
    const bytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0xff, 0x10]);

    expect(await cache.get("/f_webp/test.png")).toBeNull();

    await cache.set("/f_webp/test.png", bytes, {
      contentType: "image/webp",
      etag: '"abc"',
    });

    const hit = await cache.get("/f_webp/test.png");
    expect(hit).not.toBeNull();
    expect(hit!.contentType).toBe("image/webp");
    expect(hit!.etag).toBe('"abc"');
    const stored = new Uint8Array(await Bun.file(hit!.filePath).arrayBuffer());
    expect(stored).toEqual(bytes);
  });

  test("treats expired entries as a miss and prunes them", async () => {
    const cacheDir = await makeTempDir();
    let clock = 1_000;
    const cache = createIpxDiskCache({
      cacheDir,
      maxAgeMs: 5_000,
      now: () => clock,
    });

    await cache.set("/f_webp/exp.png", new Uint8Array([1, 2, 3]), {
      contentType: "image/webp",
      etag: '"e1"',
    });
    expect(await cache.get("/f_webp/exp.png")).not.toBeNull();

    clock += 5_000;
    expect(await cache.get("/f_webp/exp.png")).toBeNull();

    await cache.prune();
    expect(await readdir(cacheDir)).toEqual([]);
  });

  test("evicts oldest entries when maxBytes is exceeded", async () => {
    const cacheDir = await makeTempDir();
    const cache = createIpxDiskCache({
      cacheDir,
      maxAgeMs: 60_000,
      maxBytes: 10,
      pruneIntervalWrites: 100,
    });

    await cache.set("/f_webp/a.png", new Uint8Array(6), {
      contentType: "image/webp",
      etag: '"a"',
    });
    await Bun.sleep(15);
    await cache.set("/f_webp/b.png", new Uint8Array(6), {
      contentType: "image/webp",
      etag: '"b"',
    });

    await cache.prune();
    expect(await cache.get("/f_webp/a.png")).toBeNull();
    expect(await cache.get("/f_webp/b.png")).not.toBeNull();
  });

  test("deduplicates concurrent misses and shares passthrough errors", async () => {
    const cacheDir = await makeTempDir();
    const cache = createIpxDiskCache({ cacheDir, maxAgeMs: 60_000 });
    let calls = 0;

    const produceOk = async () => {
      calls++;
      await Bun.sleep(20);
      return {
        kind: "ok" as const,
        bytes: new Uint8Array([7, 8, 9]),
        contentType: "image/webp",
        etag: '"sf"',
      };
    };

    const [a, b] = await Promise.all([
      cache.getOrCreate("/f_webp/same.png", produceOk),
      cache.getOrCreate("/f_webp/same.png", produceOk),
    ]);

    expect(calls).toBe(1);
    expect(a.status).toBe("miss");
    expect(b.status).toBe("miss");
    expect(
      (await cache.getOrCreate("/f_webp/same.png", produceOk)).status,
    ).toBe("hit");

    // Passthrough error is shared with all concurrent waiters (never false 404).
    let errCalls = 0;
    const produce403 = async () => {
      errCalls++;
      await Bun.sleep(20);
      return {
        kind: "passthrough" as const,
        status: 403,
        headers: { "Cache-Control": "no-store" },
        body: new Uint8Array(),
      };
    };

    const [e1, e2] = await Promise.all([
      cache.getOrCreate("/f_webp/forbidden.png", produce403),
      cache.getOrCreate("/f_webp/forbidden.png", produce403),
    ]);
    expect(errCalls).toBe(1);
    expect(e1.status).toBe("miss");
    expect(e2.status).toBe("miss");
    if (e1.status === "miss" && e2.status === "miss") {
      expect(e1.result.kind).toBe("passthrough");
      expect(e2.result.kind).toBe("passthrough");
      if (
        e1.result.kind === "passthrough" &&
        e2.result.kind === "passthrough"
      ) {
        expect(e1.result.status).toBe(403);
        expect(e2.result.status).toBe(403);
      }
    }
  });
});
