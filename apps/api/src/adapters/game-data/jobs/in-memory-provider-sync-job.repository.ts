import type {
  ProviderSyncJob,
  ProviderSyncJobRepository,
  QueuedProviderSyncJob,
  RunningProviderSyncJob,
} from "@futrob/game-data";
import { compareByTime, TIME_SORT_DIRECTION } from "@futrob/shared-kernel";

const activeStatuses = new Set<ProviderSyncJob["status"]>(["queued", "running", "retry_scheduled"]);

export class InMemoryProviderSyncJobRepository implements ProviderSyncJobRepository {
  private readonly jobs = new Map<string, ProviderSyncJob>();

  auditSnapshot(organizationId: string): readonly ProviderSyncJob[] {
    return [...this.jobs.values()].filter((job) => job.organizationId === organizationId);
  }

  enqueue(job: QueuedProviderSyncJob): Promise<ProviderSyncJob> {
    const existing = this.activeByDedupeKey(job.organizationId, job.dedupeKey);
    if (existing) return Promise.resolve(existing);
    this.jobs.set(job.id, job);
    return Promise.resolve(job);
  }

  findActiveByDedupeKey(organizationId: string, dedupeKey: string) {
    return Promise.resolve(this.activeByDedupeKey(organizationId, dedupeKey));
  }

  private activeByDedupeKey(organizationId: string, dedupeKey: string): ProviderSyncJob | null {
    return (
      [...this.jobs.values()].find(
        (candidate) =>
          candidate.organizationId === organizationId &&
          candidate.dedupeKey === dedupeKey &&
          activeStatuses.has(candidate.status),
      ) ?? null
    );
  }

  claimNext(input: Parameters<ProviderSyncJobRepository["claimNext"]>[0]) {
    const claimable = [...this.jobs.values()]
      .filter((job) => !input.jobId || job.id === input.jobId)
      .filter(
        (job) =>
          ((job.status === "queued" || job.status === "retry_scheduled") &&
            job.availableAt <= input.now) ||
          (job.status === "running" && job.leaseExpiresAt <= input.now),
      )
      .sort(compareByTime((item) => item.createdAt))[0];
    if (!claimable) return Promise.resolve(null);
    const running: RunningProviderSyncJob = {
      ...claimable,
      status: "running",
      attempt: claimable.attempt + 1,
      leaseToken: input.leaseToken,
      leaseExpiresAt: input.leaseExpiresAt,
      startedAt: input.now,
      updatedAt: input.now,
    };
    this.jobs.set(running.id, running);
    return Promise.resolve(running);
  }

  findById(id: string): Promise<ProviderSyncJob | null> {
    return Promise.resolve(this.jobs.get(id) ?? null);
  }

  findLatest(input: {
    readonly organizationId: string;
    readonly dedupeKey: string;
  }): Promise<ProviderSyncJob | null> {
    const latest = [...this.jobs.values()]
      .filter(
        (job) => job.organizationId === input.organizationId && job.dedupeKey === input.dedupeKey,
      )
      .sort(compareByTime((job) => job.createdAt, TIME_SORT_DIRECTION.desc))[0];
    return Promise.resolve(latest ?? null);
  }

  findLatestMany(input: Parameters<ProviderSyncJobRepository["findLatestMany"]>[0]) {
    const { organizationId, dedupeKeys } = input;
    return Promise.all(
      dedupeKeys.map((dedupeKey) => this.findLatest({ organizationId, dedupeKey })),
    );
  }

  recordIngestion(input: Parameters<ProviderSyncJobRepository["recordIngestion"]>[0]) {
    const running = this.runningWithLease(input.id, input.leaseToken);
    if (!running || running.ingestedMatches !== undefined) return Promise.resolve(false);
    this.jobs.set(input.id, { ...running, ingestedMatches: input.matches });
    return Promise.resolve(true);
  }

  succeed(input: Parameters<ProviderSyncJobRepository["succeed"]>[0]) {
    const running = this.runningWithLease(input.id, input.leaseToken);
    if (!running) return Promise.resolve(false);
    this.jobs.set(input.id, {
      ...running,
      status: "succeeded",
      completedAt: input.completedAt,
      updatedAt: input.completedAt,
    });
    return Promise.resolve(true);
  }

  scheduleRetry(input: Parameters<ProviderSyncJobRepository["scheduleRetry"]>[0]) {
    const running = this.runningWithLease(input.id, input.leaseToken);
    if (!running) return Promise.resolve(false);
    this.jobs.set(input.id, {
      ...running,
      status: "retry_scheduled",
      availableAt: input.availableAt,
      lastErrorCode: input.lastErrorCode,
      updatedAt: input.availableAt,
    });
    return Promise.resolve(true);
  }

  moveToDead(input: Parameters<ProviderSyncJobRepository["moveToDead"]>[0]) {
    const running = this.runningWithLease(input.id, input.leaseToken);
    if (!running) return Promise.resolve(false);
    this.jobs.set(input.id, {
      ...running,
      status: "dead",
      completedAt: input.completedAt,
      lastErrorCode: input.lastErrorCode,
      updatedAt: input.completedAt,
    });
    return Promise.resolve(true);
  }

  private runningWithLease(id: string, leaseToken: string): RunningProviderSyncJob | null {
    const job = this.jobs.get(id);
    return job?.status === "running" && job.leaseToken === leaseToken ? job : null;
  }
}
