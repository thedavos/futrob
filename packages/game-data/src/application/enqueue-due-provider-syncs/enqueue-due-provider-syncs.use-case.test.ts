import { err, ok } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type { ProviderSyncJob, ProviderSyncJobRepository } from "../../index.ts";
import type { DueProviderSyncTarget } from "../../domain/ports/due-provider-sync-target.feed.ts";
import { providerSyncDedupeKey } from "../../domain/entities/provider-sync-job.ts";
import { ProviderSyncQuotaExhausted } from "../../domain/errors/provider-sync-job.errors.ts";
import { PROVIDER_SYNC_ENQUEUE_COOLDOWN_MS } from "../../domain/policies/provider-sync-enqueue-coverage.ts";
import { EnqueueProviderSyncJobUseCase } from "../enqueue-provider-sync-job/enqueue-provider-sync-job.use-case.ts";
import { EnqueueDueProviderSyncsUseCase } from "./enqueue-due-provider-syncs.use-case.ts";

const now = new Date("2026-10-10T20:00:00.000Z");

function target(
  matchType: string,
  externalClubId = "10754",
  organizationId = "org-1",
): DueProviderSyncTarget {
  return {
    organizationId,
    providerKey: "ea-clubs",
    externalClubId,
    platform: "common-gen5",
    gameEdition: "fc26",
    matchType,
    maxResultCount: 50,
  };
}

class MemoryJobs implements ProviderSyncJobRepository {
  readonly jobs: ProviderSyncJob[] = [];

  enqueue(job: ProviderSyncJob): Promise<ProviderSyncJob> {
    const existing = this.jobs.find(
      (candidate) =>
        candidate.organizationId === job.organizationId &&
        candidate.dedupeKey === job.dedupeKey &&
        (candidate.status === "queued" ||
          candidate.status === "running" ||
          candidate.status === "retry_scheduled"),
    );
    if (existing) return Promise.resolve(existing);
    this.jobs.push(job);
    return Promise.resolve(job);
  }

  findActiveByDedupeKey(
    organizationId: string,
    dedupeKey: string,
  ): Promise<ProviderSyncJob | null> {
    return Promise.resolve(
      this.jobs.find(
        (job) =>
          job.organizationId === organizationId &&
          job.dedupeKey === dedupeKey &&
          (job.status === "queued" || job.status === "running" || job.status === "retry_scheduled"),
      ) ?? null,
    );
  }

  claimNext(): Promise<null> {
    return Promise.resolve(null);
  }

  findById(): Promise<null> {
    return Promise.resolve(null);
  }

  findLatest(input: {
    readonly organizationId: string;
    readonly dedupeKey: string;
  }): Promise<ProviderSyncJob | null> {
    const matches = this.jobs.filter(
      (job) => job.organizationId === input.organizationId && job.dedupeKey === input.dedupeKey,
    );
    return Promise.resolve(matches.at(-1) ?? null);
  }

  findLatestMany(input: Parameters<ProviderSyncJobRepository["findLatestMany"]>[0]) {
    const { organizationId, dedupeKeys } = input;
    return Promise.all(
      dedupeKeys.map((dedupeKey) => this.findLatest({ organizationId, dedupeKey })),
    );
  }

  succeed(): Promise<boolean> {
    return Promise.resolve(false);
  }

  recordIngestion(): Promise<boolean> {
    return Promise.resolve(false);
  }

  scheduleRetry(): Promise<boolean> {
    return Promise.resolve(false);
  }

  moveToDead(): Promise<boolean> {
    return Promise.resolve(false);
  }
}

const MATCH_TYPES = ["leagueMatch", "playoffMatch", "friendlyMatch"] as const;

function clubTargets(organizationId: string, externalClubId: string) {
  return MATCH_TYPES.map((matchType) => target(matchType, externalClubId, organizationId));
}

/** Monthly allowance per organization, keyed by job id like the billing ledger. */
class CountingQuota {
  readonly used = new Map<string, Set<string>>();

  constructor(private readonly limits: ReadonlyMap<string, number>) {}

  usedBy(organizationId: string): number {
    return this.used.get(organizationId)?.size ?? 0;
  }

  reserve(input: { readonly organizationId: string; readonly jobId: string }) {
    const used = this.used.get(input.organizationId) ?? new Set<string>();
    const max = this.limits.get(input.organizationId) ?? Infinity;
    if (!used.has(input.jobId) && used.size >= max) {
      return Promise.resolve(
        err(
          new ProviderSyncQuotaExhausted({
            code: "game_data.sync_quota_exhausted",
            message: "quota exhausted",
            max,
            used: used.size,
            resetsAt: new Date("2026-11-01T00:00:00.000Z"),
          }),
        ),
      );
    }
    used.add(input.jobId);
    this.used.set(input.organizationId, used);
    return Promise.resolve(ok(undefined));
  }

  release(input: { readonly organizationId: string; readonly jobId: string }) {
    this.used.get(input.organizationId)?.delete(input.jobId);
    return Promise.resolve();
  }
}

/**
 * Serves the targets in order, leaving out excluded organizations. Unlike the adapters it
 * keeps covered targets, so the use case's own coverage check is exercised.
 */
function pagedFeed(all: readonly DueProviderSyncTarget[]) {
  const calls: { readonly excluded: readonly string[] }[] = [];
  return {
    calls,
    list: (input: {
      readonly limit: number;
      readonly excludeOrganizationIds: readonly string[];
    }) => {
      calls.push({ excluded: [...input.excludeOrganizationIds] });
      return Promise.resolve(
        all
          .filter((candidate) => !input.excludeOrganizationIds.includes(candidate.organizationId))
          .slice(0, input.limit),
      );
    },
  };
}

function harness(
  targets: readonly DueProviderSyncTarget[],
  maxEnqueues = 20,
  options: {
    readonly automatic?: (organizationId: string) => boolean;
    readonly quotaLimits?: ReadonlyMap<string, number>;
    readonly scanLimit?: number;
  } = {},
) {
  const jobs = new MemoryJobs();
  let nextId = 0;
  const ids = { generate: () => `id-${++nextId}` };
  const clock = { now: () => now };
  const quota = new CountingQuota(options.quotaLimits ?? new Map());
  const planChecks: string[] = [];
  const enqueue = new EnqueueProviderSyncJobUseCase({
    jobs,
    ids,
    clock,
    maxAttempts: 4,
    transaction: { runInTransaction: (operation) => operation() },
    quota,
  });
  const feed = pagedFeed(targets);
  const useCase = new EnqueueDueProviderSyncsUseCase({
    targets: feed,
    jobs,
    enqueue,
    automaticSync: {
      allowsAutomaticSync: (organizationId) => {
        planChecks.push(organizationId);
        return Promise.resolve(options.automatic?.(organizationId) ?? true);
      },
    },
    ids,
    clock,
    maxEnqueues,
    scanLimit: options.scanLimit,
  });
  return { jobs, useCase, quota, feed, planChecks, enqueue };
}

describe("EnqueueDueProviderSyncsUseCase", () => {
  it("persists one job per target and repeats as already covered", async () => {
    const { jobs, useCase } = harness([target("leagueMatch"), target("friendlyMatch")]);

    const first = await useCase.execute();
    const second = await useCase.execute();

    expect(first).toMatchObject({ enqueued: 2, alreadyCovered: 0, deferred: 0 });
    expect(first.jobs).toHaveLength(2);
    expect(new Set(first.jobs.map((job) => job.id)).size).toBe(2);
    expect(second).toMatchObject({ enqueued: 0, alreadyCovered: 2, deferred: 0, jobs: [] });
    expect(jobs.jobs).toHaveLength(2);
  });

  it("skips a success inside the cooldown and enqueues again once it elapses", async () => {
    const club = target("leagueMatch");
    const { jobs, useCase } = harness([club]);
    const succeededAt = new Date(now.getTime() - 60_000);
    jobs.jobs.push({
      id: "job-old",
      organizationId: club.organizationId,
      providerKey: club.providerKey,
      kind: "recent-matches",
      sync: club,
      dedupeKey: providerSyncDedupeKey({ providerKey: club.providerKey, sync: club }),
      requestId: "request-old",
      status: "succeeded",
      attempt: 1,
      maxAttempts: 4,
      createdAt: succeededAt,
      updatedAt: succeededAt,
      completedAt: succeededAt,
    });

    const covered = await useCase.execute();
    expect(covered).toMatchObject({ enqueued: 0, alreadyCovered: 1, jobs: [] });

    jobs.jobs[0] = {
      ...(jobs.jobs[0] as Extract<ProviderSyncJob, { status: "succeeded" }>),
      completedAt: new Date(now.getTime() - PROVIDER_SYNC_ENQUEUE_COOLDOWN_MS),
    };
    const again = await useCase.execute();
    expect(again.enqueued).toBe(1);
    expect(jobs.jobs).toHaveLength(2);
  });

  it("stops at the tick cap and leaves the rest deferred", async () => {
    const { useCase } = harness(
      [
        target("leagueMatch", "club-a"),
        target("leagueMatch", "club-b"),
        target("leagueMatch", "club-c"),
      ],
      1,
    );

    const result = await useCase.execute();

    expect(result.enqueued).toBe(1);
    expect(result.deferred).toBe(2);
    expect(result.jobs[0]?.requestId).toBeTruthy();
  });

  it("skips organizations without automatic sync before reserving quota", async () => {
    const plans = new Map([
      ["org-free", false],
      ["org-pro", true],
      ["org-league", true],
    ]);
    const { useCase, quota, jobs, planChecks } = harness(
      [
        ...clubTargets("org-free", "free-a"),
        ...clubTargets("org-pro", "pro-a"),
        ...clubTargets("org-free", "free-b"),
        ...clubTargets("org-league", "league-a"),
      ],
      20,
      { automatic: (organizationId) => plans.get(organizationId) ?? false },
    );

    const result = await useCase.execute();

    expect(result).toMatchObject({ enqueued: 6, skippedByPlan: 6, alreadyCovered: 0, deferred: 0 });
    expect(quota.usedBy("org-free")).toBe(0);
    expect(quota.usedBy("org-pro")).toBe(3);
    expect(quota.usedBy("org-league")).toBe(3);
    expect(jobs.jobs.some((job) => job.organizationId === "org-free")).toBe(false);
    // One plan read per organization and run, not one per target.
    expect([...planChecks].sort()).toEqual(["org-free", "org-league", "org-pro"]);
  });

  it("applies an upgrade on the next run", async () => {
    let automatic = false;
    const { useCase, quota } = harness(clubTargets("org-free", "club-a"), 20, {
      automatic: () => automatic,
    });

    const before = await useCase.execute();
    automatic = true;
    const after = await useCase.execute();

    expect(before).toMatchObject({ enqueued: 0, skippedByPlan: 3, deferred: 0 });
    expect(after).toMatchObject({ enqueued: 3, skippedByPlan: 0, deferred: 0 });
    expect(quota.usedBy("org-free")).toBe(3);
  });

  it("scans past a first page filled by excluded organizations", async () => {
    const { useCase, feed } = harness(
      [
        ...clubTargets("org-free-1", "free-a"),
        ...clubTargets("org-free-2", "free-b"),
        ...clubTargets("org-pro", "pro-a"),
      ],
      20,
      { automatic: (organizationId) => organizationId === "org-pro", scanLimit: 3 },
    );

    const result = await useCase.execute();

    expect(result).toMatchObject({ enqueued: 3, skippedByPlan: 6, deferred: 0 });
    expect(feed.calls.map((call) => call.excluded)).toEqual([
      [],
      ["org-free-1"],
      ["org-free-1", "org-free-2"],
    ]);
  });

  it("leaves manual syncs of a Free organization to its quota", async () => {
    const { useCase, enqueue, quota } = harness(clubTargets("org-free", "club-a"), 20, {
      automatic: () => false,
      quotaLimits: new Map([["org-free", 2]]),
    });
    const manual = (externalClubId: string) =>
      enqueue.execute({
        organizationId: "org-free",
        providerKey: "ea-clubs",
        requestId: `request-${externalClubId}`,
        sync: { ...target("friendlyMatch", externalClubId, "org-free") },
      });

    expect((await useCase.execute()).skippedByPlan).toBe(3);
    expect((await manual("manual-1")).isOk()).toBe(true);
    expect((await manual("manual-2")).isOk()).toBe(true);
    const exhausted = await manual("manual-3");

    expect(!exhausted.isOk() && exhausted.error.code).toBe("game_data.sync_quota_exhausted");
    expect(quota.usedBy("org-free")).toBe(2);
  });
});
