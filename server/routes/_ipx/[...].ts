import { createHash } from "node:crypto";
import path from "node:path";
import { fromWebHandler, lazyEventHandler } from "h3";
import {
  WEB_INPUT_FORMATS,
  createIPX,
  createIPXFetchHandler,
  ipxFSStorage,
  ipxHttpStorage,
  parseIPXURL,
} from "ipx";
import sharp from "sharp";
import { withoutBase } from "ufo";
import {
  createIpxDiskCache,
  matchesIfNoneMatch,
  type IpxProducerResult,
} from "~/server/lib/ipx-cache";

// Apply sharp memory/thread limits even if updateMapPreview hasn't loaded yet.
sharp.cache(false);
sharp.concurrency(2);

const IPX_CACHE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days on disk
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
const STATIC_CACHE_CONTROL = "public, max-age=86400";
const MAX_CONCURRENT_ENCODES = 2;
const ALLOWED_MODIFIERS = ["f", "s", "w", "h", "q"] as const;
const ALLOWED_MODIFIER_SET = new Set<string>(ALLOWED_MODIFIERS);

type IpxRuntimeConfig = {
  baseURL?: string;
  alias?: Record<string, string>;
  fs?: { dir?: string | string[] };
  http?: { domains?: string[] };
};

function resolveFsDirs(dir: string | string[]): string[] {
  const dirs = Array.isArray(dir) ? dir : [dir];
  return dirs.map((d) =>
    path.isAbsolute(d) ? d : path.resolve(process.cwd(), ".output/server", d),
  );
}

function createSemaphore(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= max) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

/**
 * Strips query string, validates modifiers (rejecting `f_auto` and unknown
 * modifiers to prevent cache-busting DoS), and returns a canonical cache key.
 */
function canonicalizeIpxRequest(
  rawUrl: string,
  appBaseURL: string,
  ipxBaseURL: string,
): { canonicalKey: string; cleanUrl: string; isVersioned: boolean } | null {
  const parsed = new URL(rawUrl);
  let pathname = withoutBase(parsed.pathname, appBaseURL);
  if (
    ipxBaseURL &&
    (pathname === ipxBaseURL || pathname.startsWith(`${ipxBaseURL}/`))
  ) {
    pathname = pathname.slice(ipxBaseURL.length) || "/";
  }

  const ipxParsed = parseIPXURL(parsed.origin + pathname);
  const modifierEntries = Object.entries(ipxParsed.modifiers);
  for (const [k, v] of modifierEntries) {
    if (!ALLOWED_MODIFIER_SET.has(k)) return null;
    if (k === "f" && v === "auto") return null;
  }

  const sortedModifiers =
    modifierEntries.length > 0
      ? modifierEntries
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${k}_${v}`)
          .join("&")
      : "_";

  const canonicalKey = `/${sortedModifiers}/${ipxParsed.id}`;
  // Versioned/ID-addressed API endpoints can be cached immutably by browsers;
  // unversioned static files under public/ get a 1-day browser TTL.
  const isVersioned = ipxParsed.id.includes("/api/image/");
  return {
    canonicalKey,
    cleanUrl: `${parsed.origin}${parsed.pathname}`,
    isVersioned,
  };
}

const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'none'",
  "X-Content-Type-Options": "nosniff",
} as const;

export default lazyEventHandler(() => {
  const config = useRuntimeConfig();
  const opts = (config.ipx ?? {}) as IpxRuntimeConfig;

  const fsStorage = opts.fs?.dir
    ? ipxFSStorage({ ...opts.fs, dir: resolveFsDirs(opts.fs.dir) })
    : undefined;
  const httpStorage = opts.http?.domains
    ? ipxHttpStorage({ ...opts.http })
    : undefined;

  const storage = fsStorage ?? httpStorage;
  if (!storage) {
    throw new Error("IPX storage is not configured!");
  }

  const baseURL = (opts.baseURL || "/_ipx").replace(/\/+$/, "");
  const ipx = createIPX({
    ...opts,
    storage,
    httpStorage,
    allowedInputFormats: WEB_INPUT_FORMATS,
    allowedModifiers: [...ALLOWED_MODIFIERS],
    maxOutputDimension: 2048,
  });

  const fetchHandler = createIPXFetchHandler(ipx, {
    parseURL(url) {
      const parsedURL = new URL(url);
      let pathname = withoutBase(parsedURL.pathname, config.app.baseURL);
      if (
        baseURL &&
        (pathname === baseURL || pathname.startsWith(`${baseURL}/`))
      ) {
        pathname = pathname.slice(baseURL.length) || "/";
      }
      return parseIPXURL(parsedURL.origin + pathname);
    },
  });

  const diskCache = createIpxDiskCache({
    cacheDir: path.resolve(process.cwd(), ".cache/ipx"),
    maxAgeMs: IPX_CACHE_MAX_AGE_SECONDS * 1000,
  });
  const withEncodeSlot = createSemaphore(MAX_CONCURRENT_ENCODES);

  return fromWebHandler(async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const canonical = canonicalizeIpxRequest(
      request.url,
      config.app.baseURL,
      baseURL,
    );
    if (!canonical) {
      return new Response("Bad Request", {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const ifNoneMatch = request.headers.get("if-none-match");
    const cacheControl = canonical.isVersioned
      ? IMMUTABLE_CACHE_CONTROL
      : STATIC_CACHE_CONTROL;

    const outcome = await diskCache.getOrCreate(
      canonical.canonicalKey,
      async (): Promise<IpxProducerResult> =>
        withEncodeSlot(async () => {
          // Always produce from a clean, unconditional GET so HEAD or
          // If-None-Match requests can never poison the disk cache.
          const res = await fetchHandler(
            new Request(canonical.cleanUrl, { method: "GET" }),
          );
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (res.status !== 200) {
            return {
              kind: "passthrough",
              status: res.status,
              headers: {
                "Content-Type": res.headers.get("content-type") ?? "text/plain",
                "Cache-Control": "no-store",
                ...SECURITY_HEADERS,
              },
              body: bytes,
            };
          }
          const contentType =
            res.headers.get("content-type") ?? "application/octet-stream";
          const etag =
            res.headers.get("etag") ??
            `"${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}"`;
          return { kind: "ok", bytes, contentType, etag };
        }),
    );

    if (outcome.status === "miss" && outcome.result.kind === "passthrough") {
      const { status, headers, body } = outcome.result;
      return new Response(
        request.method === "HEAD" ? null : Buffer.from(body),
        { status, headers },
      );
    }

    const { contentType, etag } =
      outcome.status === "hit"
        ? outcome.hit
        : (outcome.result as Extract<IpxProducerResult, { kind: "ok" }>);

    const headers = {
      "Content-Type": contentType,
      "Cache-Control": cacheControl,
      ETag: etag,
      "X-IPX-Cache": outcome.status === "hit" ? "HIT" : "MISS",
      ...SECURITY_HEADERS,
    };

    if (matchesIfNoneMatch(ifNoneMatch, etag)) {
      return new Response(null, { status: 304, headers });
    }

    if (request.method === "HEAD") {
      return new Response(null, { status: 200, headers });
    }

    const body =
      outcome.status === "hit"
        ? Bun.file(outcome.hit.filePath)
        : Buffer.from(
            (outcome.result as Extract<IpxProducerResult, { kind: "ok" }>)
              .bytes,
          );
    return new Response(body, { status: 200, headers });
  });
});
