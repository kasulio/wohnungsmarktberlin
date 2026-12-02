import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { Effect, Layer, Result } from "effect";
import { type PropertyManagementId } from "~/data/propertyManagements/configs";
import { type PropertyManagement, type ScrapedFlat } from "~/data/schemas";
import { FetchError, Http } from "~/lib/http";
import { flat, flatUrlJob } from "~/server/db/schema";
import { type Db, type DbClient } from "~/server/db/service";
import { makeTestDb, testDbLayer } from "~/server/db/testing";
import { Scrapers } from "./services";
import { syncListings } from "./sync-listings";

let db: DbClient;
let listed: string[] | Error;
let probeResponses: Map<string, string | FetchError>;
let probedUrls: string[];

beforeEach(() => {
  db = makeTestDb();
  listed = [];
  probeResponses = new Map();
  probedUrls = [];
});

const livePage = (u: string) =>
  JSON.stringify({
    url: u,
    title: "Schöne Wohnung",
    addressText: "Musterstraße 1, 10115 Berlin",
    imageUrl: undefined,
  } satisfies ScrapedFlat);

const fakeScraper: PropertyManagement = {
  slug: "degewo",
  name: "degewo",
  extractUrls: async () => {
    if (listed instanceof Error) throw listed;
    return listed;
  },
  extractDataFromHtml: (html) => JSON.parse(html) as ScrapedFlat,
};

const provide = <A, E>(effect: Effect.Effect<A, E, Scrapers | Db | Http>) =>
  effect.pipe(
    Effect.provide(
      Layer.mergeAll(
        testDbLayer(db),
        Layer.succeed(Scrapers, { degewo: fakeScraper }),
        Layer.succeed(Http, {
          text: (req) =>
            Effect.suspend(() => {
              probedUrls.push(req.url);
              const entry = probeResponses.get(req.url);
              if (entry instanceof FetchError) return Effect.fail(entry);
              if (typeof entry === "string") return Effect.succeed(entry);
              return Effect.succeed(livePage(req.url));
            }),
          json: () => Effect.die("unused"),
          bytes: () => Effect.die("unused"),
        }),
      ),
    ),
  );

const sync = (id: PropertyManagementId = "degewo") =>
  Effect.runPromise(provide(syncListings(id)));

const syncFailure = async (id: PropertyManagementId = "degewo") => {
  const result = await Effect.runPromise(
    Effect.result(provide(syncListings(id))),
  );
  if (Result.isSuccess(result)) throw new Error("expected a failure");
  return result.failure;
};

const url = (n: number) => `https://degewo.example/flat/${n}`;
const longAgo = new Date("2026-01-01T00:00:00Z");

const addFlat = (u: string, deleted: Date | null = null) =>
  db
    .insert(flat)
    .values({
      url: u,
      propertyManagementId: "degewo",
      title: "t",
      addressText: "a",
      firstSeen: longAgo,
      lastSeen: longAgo,
      deleted,
    })
    .run();

const addJob = (u: string, status: "pending" | "completed" | "failed") =>
  db
    .insert(flatUrlJob)
    .values({
      url: u,
      propertyManagementId: "degewo",
      createdAt: longAgo,
      status,
    })
    .run();

const flatFor = (u: string) =>
  db.select().from(flat).where(eq(flat.url, u)).get();
const jobFor = (u: string) =>
  db.select().from(flatUrlJob).where(eq(flatUrlJob.url, u)).get();

test("queues a pending job for each newly listed url, once", async () => {
  listed = [url(1), url(2), url(1)];

  const stats = await sync();

  expect(stats).toMatchObject({ extractedUrls: 2, newJobsCreated: 2 });
  expect(
    db
      .select()
      .from(flatUrlJob)
      .all()
      .map((j) => [j.url, j.status]),
  ).toEqual([
    [url(1), "pending"],
    [url(2), "pending"],
  ]);
});

test("soft-deletes flats no longer listed and marks the rest as seen", async () => {
  addFlat(url(1));
  addFlat(url(2));
  listed = [url(1)];

  const stats = await sync();

  expect(stats).toMatchObject({
    existingActiveFlats: 2,
    flatsDeleted: 1,
    flatsUpdated: 1,
  });
  expect(flatFor(url(2))!.deleted).not.toBeNull();
  expect(flatFor(url(1))).toMatchObject({ deleted: null });
  expect(flatFor(url(1))!.lastSeen.getTime()).toBeGreaterThan(
    longAgo.getTime(),
  );
});

test("requeues a finished job when its url is listed again without an active flat", async () => {
  addFlat(url(1), longAgo);
  addJob(url(1), "completed");
  addJob(url(2), "failed");
  addJob(url(3), "pending");
  listed = [url(1), url(2), url(3)];

  const stats = await sync();

  expect(stats).toMatchObject({
    jobsReset: 2,
    duplicateJobsFiltered: 3,
    newJobsCreated: 0,
  });
  expect(jobFor(url(1))).toMatchObject({ status: "pending" });
  expect(jobFor(url(1))!.createdAt.getTime()).toBeGreaterThan(
    longAgo.getTime(),
  );
  expect(jobFor(url(2))).toMatchObject({ status: "pending" });
  expect(jobFor(url(3))!.createdAt).toEqual(longAgo);
});

test("changes nothing when the listing page cannot be read", async () => {
  addFlat(url(1));
  listed = new Error("HTTP 503 for https://degewo.example/");

  const error = await syncFailure();

  expect(error).toMatchObject({
    _tag: "ListingsError",
    message: "Could not list degewo: HTTP 503 for https://degewo.example/",
  });
  expect(flatFor(url(1))).toMatchObject({ deleted: null, lastSeen: longAgo });
});

test("fails for a company without a scraper", async () => {
  const error = await syncFailure("howoge");
  expect(error).toMatchObject({ message: "No scraper configured for howoge" });
});

test("aborts without deleting when 0 urls are returned and sampled flats are still live", async () => {
  addFlat(url(1));
  addFlat(url(2));
  addFlat(url(3));
  addFlat(url(4));
  listed = [];

  const error = await syncFailure();

  expect(probedUrls).toHaveLength(3);
  expect(error).toMatchObject({
    _tag: "EmptyListingsAnomalyError",
    existingActiveFlats: 4,
    probe: { sampled: 3, live: 3, gone: 0, invalid: 0, error: 0 },
  });
  expect(error.message).toContain("3/3 still live");
  expect(flatFor(url(1))!.deleted).toBeNull();
  expect(flatFor(url(2))!.deleted).toBeNull();
  expect(flatFor(url(3))!.deleted).toBeNull();
  expect(flatFor(url(4))!.deleted).toBeNull();
});

test("soft-deletes when 0 urls are returned and all 3 sampled active flats return 404/410", async () => {
  for (let i = 1; i <= 5; i++) {
    const u = url(i);
    addFlat(u);
    probeResponses.set(
      u,
      FetchError.of(u, { reason: "status", status: i % 2 === 0 ? 410 : 404 }),
    );
  }
  listed = [];

  const stats = await sync();

  expect(probedUrls).toHaveLength(3);
  expect(stats).toMatchObject({
    existingActiveFlats: 5,
    extractedUrls: 0,
    flatsDeleted: 5,
  });
  for (let i = 1; i <= 5; i++) {
    expect(flatFor(url(i))!.deleted).not.toBeNull();
  }
});

test("aborts when sampled flats return 5xx/network errors or unparseable 200 pages (maintenance/WAF)", async () => {
  for (let i = 1; i <= 3; i++) {
    const u = url(i);
    addFlat(u);
    probeResponses.set(u, "<html><body>Wartungsarbeiten</body></html>");
  }
  listed = [];

  const maintenanceError = await syncFailure();
  expect(maintenanceError).toMatchObject({
    _tag: "EmptyListingsAnomalyError",
    probe: { sampled: 3, live: 0, gone: 0, invalid: 3, error: 0 },
  });
  expect(maintenanceError.message).toContain("3/3 unparseable");
  expect(flatFor(url(1))!.deleted).toBeNull();

  // Also abort on 503 outage
  probedUrls = [];
  for (let i = 1; i <= 3; i++) {
    const u = url(i);
    probeResponses.set(u, FetchError.of(u, { reason: "status", status: 503 }));
  }

  const outageError = await syncFailure();
  expect(outageError).toMatchObject({
    _tag: "EmptyListingsAnomalyError",
    probe: { sampled: 3, live: 0, gone: 0, invalid: 0, error: 3 },
  });
  expect(outageError.message).toContain("3/3 fetch errors");
  expect(flatFor(url(1))!.deleted).toBeNull();
});

test("aborts even if all 3 probes return 404 when active inventory exceeds the auto-delete cap", async () => {
  for (let i = 1; i <= 16; i++) {
    const u = url(i);
    addFlat(u);
    probeResponses.set(u, FetchError.of(u, { reason: "status", status: 404 }));
  }
  listed = [];

  const error = await syncFailure();

  expect(probedUrls).toHaveLength(3);
  expect(error).toMatchObject({
    _tag: "EmptyListingsAnomalyError",
    existingActiveFlats: 16,
    probe: { sampled: 3, live: 0, gone: 3, invalid: 0, error: 0 },
  });
  expect(error.message).toContain("exceeds auto-delete cap");
  expect(flatFor(url(1))!.deleted).toBeNull();
});

test("still allows legitimate delisting to 0 without probing when fewer than 3 flats were active", async () => {
  addFlat(url(1));
  addFlat(url(2));
  listed = [];

  const stats = await sync();

  expect(probedUrls).toHaveLength(0);
  expect(stats).toMatchObject({ existingActiveFlats: 2, flatsDeleted: 2 });
  expect(flatFor(url(1))!.deleted).not.toBeNull();
  expect(flatFor(url(2))!.deleted).not.toBeNull();
});
