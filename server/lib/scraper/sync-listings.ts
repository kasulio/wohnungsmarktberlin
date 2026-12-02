import { and, eq, inArray, isNull } from "drizzle-orm";
import { Clock, Data, Effect, Result } from "effect";
import { type PropertyManagementId } from "~/data/propertyManagements/configs";
import { type PropertyManagement } from "~/data/schemas";
import { Http } from "~/lib/http";
import { flat, flatUrlJob } from "~/server/db/schema";
import { query } from "~/server/db/service";
import { scraperFor } from "./services";

export type SyncListingsStats = {
  existingActiveFlats: number;
  extractedUrls: number;
  flatsDeleted: number;
  newJobsCreated: number;
  flatsUpdated: number;
  duplicateJobsFiltered: number;
  jobsReset: number;
};

export const emptySyncStats = (): SyncListingsStats => ({
  existingActiveFlats: 0,
  extractedUrls: 0,
  flatsDeleted: 0,
  newJobsCreated: 0,
  flatsUpdated: 0,
  duplicateJobsFiltered: 0,
  jobsReset: 0,
});

export class ListingsError extends Data.TaggedError("ListingsError")<{
  propertyManagementId: string;
  cause: unknown;
  message: string;
}> {}

/** Minimum active flats before a 0-URL scrape triggers fluke verification. */
export const EMPTY_SYNC_ABORT_THRESHOLD = 3;

/**
 * Maximum active flats that may be auto-deleted on a 0-URL scrape even when
 * all sampled flats return 404/410 (protects against URL-scheme migrations on
 * large inventories).
 */
export const EMPTY_SYNC_MAX_AUTO_DELETE = 15;

/** Number of random active flats probed when a listing page returns 0 URLs. */
export const EMPTY_SYNC_PROBE_SAMPLE_SIZE = 3;

export type ProbeOutcome = "live" | "gone" | "invalid" | "error";

export type EmptyProbeSummary = {
  sampled: number;
  live: number;
  gone: number;
  invalid: number;
  error: number;
};

export class EmptyListingsAnomalyError extends Data.TaggedError(
  "EmptyListingsAnomalyError",
)<{
  propertyManagementId: string;
  existingActiveFlats: number;
  probe: EmptyProbeSummary;
  message: string;
}> {}

function sampleUpTo<T>(items: readonly T[], limit: number): T[] {
  const copy = [...items];
  const count = Math.min(copy.length, limit);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(Math.random() * (copy.length - i));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy.slice(0, count);
}

function formatProbeSummary(probe: EmptyProbeSummary): string {
  const parts: string[] = [];
  if (probe.live > 0) parts.push(`${probe.live}/${probe.sampled} still live`);
  if (probe.gone > 0)
    parts.push(`${probe.gone}/${probe.sampled} returned 404/410`);
  if (probe.invalid > 0)
    parts.push(`${probe.invalid}/${probe.sampled} unparseable`);
  if (probe.error > 0)
    parts.push(`${probe.error}/${probe.sampled} fetch errors`);
  return parts.join(", ") || "0 sampled";
}

const probeActiveFlat = (scraper: PropertyManagement, url: string) =>
  Effect.gen(function* () {
    const http = yield* Http;
    const result = yield* Effect.result(
      http.text({ url, ...scraper.getFetchOptions?.() }),
    );

    if (Result.isFailure(result)) {
      const err = result.failure;
      if (
        err.reason === "status" &&
        (err.status === 404 || err.status === 410)
      ) {
        return "gone" satisfies ProbeOutcome;
      }
      return "error" satisfies ProbeOutcome;
    }

    try {
      const parsed = scraper.extractDataFromHtml(result.success, url);
      return parsed.title?.trim()
        ? ("live" satisfies ProbeOutcome)
        : ("invalid" satisfies ProbeOutcome);
    } catch {
      return "invalid" satisfies ProbeOutcome;
    }
  });

const probeActiveFlats = (
  scraper: PropertyManagement,
  activeUrls: readonly string[],
) =>
  Effect.gen(function* () {
    const sample = sampleUpTo(activeUrls, EMPTY_SYNC_PROBE_SAMPLE_SIZE);
    const summary: EmptyProbeSummary = {
      sampled: sample.length,
      live: 0,
      gone: 0,
      invalid: 0,
      error: 0,
    };

    for (const url of sample) {
      const outcome = yield* probeActiveFlat(scraper, url);
      summary[outcome]++;
    }

    return summary;
  });

const listUrls = (
  propertyManagementId: PropertyManagementId,
  scraper: PropertyManagement,
) =>
  Effect.gen(function* () {
    const urls = yield* Effect.tryPromise({
      try: () => scraper.extractUrls(),
      catch: (cause) =>
        new ListingsError({
          propertyManagementId,
          cause,
          message: `Could not list ${propertyManagementId}: ${cause instanceof Error ? cause.message : String(cause)}`,
        }),
    });
    return [...new Set(urls)];
  });

/**
 * Brings the DB in line with a company's current listing page: queues jobs for
 * new urls, soft-deletes flats no longer listed, refreshes `lastSeen` of the
 * rest. When listing returns 0 URLs against 3+ active flats, up to 3 random
 * active flats are probed: deletion only proceeds if all sampled flats return
 * 404/410 and total active flats are within the auto-delete safety cap.
 */
export const syncListings = (propertyManagementId: PropertyManagementId) =>
  Effect.gen(function* () {
    const scraper = yield* scraperFor(propertyManagementId);
    const urls = yield* listUrls(propertyManagementId, scraper);

    // When a listing scrape returns 0 URLs against an active inventory, probe
    // up to 3 random active flats outside the write transaction to tell a
    // genuinely empty provider (all 404/410) apart from a broken scraper or
    // maintenance/WAF fluke.
    let verifiedEmpty = false;
    if (urls.length === 0) {
      const activeBefore = yield* query("check active flats", async (db) =>
        db
          .select({ id: flat.id, url: flat.url })
          .from(flat)
          .where(
            and(
              eq(flat.propertyManagementId, propertyManagementId),
              isNull(flat.deleted),
            ),
          )
          .all(),
      );

      if (activeBefore.length >= EMPTY_SYNC_ABORT_THRESHOLD) {
        const probe = yield* probeActiveFlats(
          scraper,
          activeBefore.map((f) => f.url),
        );
        const allConfirmedGone =
          probe.sampled > 0 && probe.gone === probe.sampled;
        const withinCap = activeBefore.length <= EMPTY_SYNC_MAX_AUTO_DELETE;

        if (allConfirmedGone && withinCap) {
          verifiedEmpty = true;
          yield* Effect.logWarning(
            `0 URLs returned for ${propertyManagementId}; ${probe.gone}/${probe.sampled} sampled active flats returned 404/410, proceeding to soft-delete ${activeBefore.length} flat(s)`,
          );
        } else {
          const capNote =
            allConfirmedGone && !withinCap
              ? `, exceeds auto-delete cap of ${EMPTY_SYNC_MAX_AUTO_DELETE}`
              : "";
          return yield* new EmptyListingsAnomalyError({
            propertyManagementId,
            existingActiveFlats: activeBefore.length,
            probe,
            message: `Refusing to delete ${activeBefore.length} active ${propertyManagementId} flats after 0 URLs were returned (probe: ${formatProbeSummary(probe)}${capNote})`,
          });
        }
      }
    }

    const now = new Date(yield* Clock.currentTimeMillis);

    const outcome = yield* query("sync listings", async (db) =>
      db.transaction((tx) => {
        const listed = new Set(urls);
        const activeFlats = tx
          .select({ id: flat.id, url: flat.url })
          .from(flat)
          .where(
            and(
              eq(flat.propertyManagementId, propertyManagementId),
              isNull(flat.deleted),
            ),
          )
          .all();

        if (
          urls.length === 0 &&
          activeFlats.length >= EMPTY_SYNC_ABORT_THRESHOLD &&
          (!verifiedEmpty || activeFlats.length > EMPTY_SYNC_MAX_AUTO_DELETE)
        ) {
          return {
            aborted: true as const,
            existingActiveFlats: activeFlats.length,
          };
        }

        const activeUrls = new Set(activeFlats.map((f) => f.url));
        const stillListed = activeFlats.filter((f) => listed.has(f.url));
        const gone = activeFlats.filter((f) => !listed.has(f.url));
        const newUrls = urls.filter((url) => !activeUrls.has(url));

        const knownJobs =
          newUrls.length > 0
            ? tx
                .select({ url: flatUrlJob.url, status: flatUrlJob.status })
                .from(flatUrlJob)
                .where(
                  and(
                    eq(flatUrlJob.propertyManagementId, propertyManagementId),
                    inArray(flatUrlJob.url, newUrls),
                  ),
                )
                .all()
            : [];
        const knownJobUrls = new Set(knownJobs.map((j) => j.url));
        const jobsToReset = knownJobs
          .filter((j) => j.status !== "pending")
          .map((j) => j.url);
        const urlsToQueue = newUrls.filter((url) => !knownJobUrls.has(url));

        if (jobsToReset.length > 0) {
          tx.update(flatUrlJob)
            .set({ status: "pending", createdAt: now })
            .where(
              and(
                eq(flatUrlJob.propertyManagementId, propertyManagementId),
                inArray(flatUrlJob.url, jobsToReset),
              ),
            )
            .run();
        }
        if (gone.length > 0) {
          tx.update(flat)
            .set({ deleted: now })
            .where(
              inArray(
                flat.id,
                gone.map((f) => f.id),
              ),
            )
            .run();
        }
        if (urlsToQueue.length > 0) {
          tx.insert(flatUrlJob)
            .values(
              urlsToQueue.map((url) => ({
                url,
                propertyManagementId,
                createdAt: now,
                status: "pending" as const,
              })),
            )
            .run();
        }
        if (stillListed.length > 0) {
          tx.update(flat)
            .set({ lastSeen: now })
            .where(
              inArray(
                flat.id,
                stillListed.map((f) => f.id),
              ),
            )
            .run();
        }

        return {
          aborted: false as const,
          stats: {
            existingActiveFlats: activeFlats.length,
            extractedUrls: urls.length,
            flatsDeleted: gone.length,
            newJobsCreated: urlsToQueue.length,
            flatsUpdated: stillListed.length,
            duplicateJobsFiltered: newUrls.length - urlsToQueue.length,
            jobsReset: jobsToReset.length,
          } satisfies SyncListingsStats,
        };
      }),
    );

    if (outcome.aborted) {
      const emptyProbe: EmptyProbeSummary = {
        sampled: 0,
        live: 0,
        gone: 0,
        invalid: 0,
        error: 0,
      };
      return yield* new EmptyListingsAnomalyError({
        propertyManagementId,
        existingActiveFlats: outcome.existingActiveFlats,
        probe: emptyProbe,
        message: `Refusing to delete ${outcome.existingActiveFlats} active ${propertyManagementId} flats after 0 URLs were returned`,
      });
    }

    return outcome.stats;
  }).pipe(
    Effect.withSpan("syncListings", {
      attributes: { propertyManagementId },
    }),
    Effect.annotateLogs({ pm: propertyManagementId }),
  );

export type SyncReport = {
  success: boolean;
  stats: SyncListingsStats;
  error?: string;
};

/** `syncListings` as a report that never fails, for run logs and the admin payload. */
export const syncListingsReport = (
  propertyManagementId: PropertyManagementId,
): Effect.Effect<
  SyncReport,
  never,
  Effect.Services<ReturnType<typeof syncListings>>
> =>
  syncListings(propertyManagementId).pipe(
    Effect.map((stats) => ({ success: true, stats })),
    Effect.catch((error) =>
      Effect.logError(
        `sync ${propertyManagementId} failed: ${error.message}`,
      ).pipe(
        Effect.as({
          success: false,
          stats: emptySyncStats(),
          error: error.message,
        }),
      ),
    ),
  );
